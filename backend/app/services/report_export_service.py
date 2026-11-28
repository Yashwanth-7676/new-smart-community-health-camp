"""Custom report builder, formula-safe CSV/XLSX/PDF exporters & scheduled report runner."""

import csv
import hashlib
import io
import json
import math
import zipfile
from datetime import UTC, datetime, timedelta
from pathlib import Path
from uuid import UUID, uuid4
from xml.sax.saxutils import escape as xml_escape

from fastapi import HTTPException, status
from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings, get_settings
from app.models.analytics import (
    AnalyticsReport,
    AnalyticsReportFormat,
    AnalyticsReportStatus,
    AnalyticsReportType,
    ReportScheduleCadence,
    ScheduledReportConfig,
    ScheduledReportRun,
)
from app.models.user import User, UserRole
from app.schemas.analytics import (
    AnalyticsDatePreset,
    AnalyticsFilterEcho,
    CustomReportCreateRequest,
    CustomReportItem,
    MetricDefinitionItem,
    PaginatedReportsResponse,
    ScheduledReportCreateRequest,
    ScheduledReportItem,
    ScheduledReportSweepResponse,
)
from app.services.analytics_service import (
    get_appointment_analytics,
    get_attendance_analytics,
    get_clinical_ops_analytics,
    get_command_center_overview,
    get_doctor_analytics,
    get_health_camp_analytics,
    get_organizer_analytics_summary,
    get_patient_analytics,
    get_volunteer_analytics,
    validate_analytics_scope,
)
from app.services.audit_service import record_audit

FORMULA_PREFIXES = ("=", "+", "-", "@", "\t", "\r")


def _effective_settings() -> Settings:
    from app.main import app as fastapi_app

    override = fastapi_app.dependency_overrides.get(get_settings)
    return override() if override is not None else get_settings()


def _resolve_safe_report_path(storage_key: str) -> Path:
    cfg = _effective_settings()
    base = Path(cfg.analytics_reports_dir).resolve()
    base.mkdir(parents=True, exist_ok=True)
    target = (base / storage_key).resolve()
    if base not in target.parents:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid report storage path."
        )
    return target


def sanitize_spreadsheet_cell(val: object) -> str:
    """Prevent CSV/XLSX spreadsheet formula injection cleanly."""
    text = "" if val is None else str(val)
    if text and text[0] in FORMULA_PREFIXES:
        return "'" + text
    return text


def _pdf_escape(text: str) -> str:
    ascii_safe = text.encode("latin-1", errors="replace").decode("latin-1")
    return ascii_safe.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")


def build_valid_pdf_bytes(
    *,
    title: str,
    generated_at: datetime,
    filter_summary: str,
    summary_pairs: list[tuple[str, str]],
    headers: list[str],
    rows: list[list[str]],
    definitions: list[MetricDefinitionItem],
    limitations: list[str],
) -> bytes:
    """Generate a valid multi-page branded %PDF-1.4 document with Page X of Y footers."""
    lines_stream: list[tuple[bool, str]] = [
        (True, "PulseCamp Health - Community Health Camp Analytics Report"),
        (True, f"Title: {title[:90]}"),
        (False, f"Generated UTC: {generated_at.strftime('%Y-%m-%d %H:%M:%S UTC')}"),
        (False, f"Scope & Filters: {filter_summary[:95]}"),
        (False, "-" * 86),
        (True, "Summary Metrics"),
    ]
    for k, v in summary_pairs:
        lines_stream.append((False, f"  {k}: {v}"))

    lines_stream.append((False, "-" * 86))
    lines_stream.append((True, f"Data Table ({len(rows)} row(s))"))
    if headers:
        lines_stream.append((True, " | ".join(h[:18] for h in headers)))
    for r in rows:
        lines_stream.append((False, " | ".join(str(c)[:18] for c in r)))

    lines_stream.append((False, "-" * 86))
    lines_stream.append((True, "Metric Definitions & Data Limitations"))
    for d in definitions:
        lines_stream.append((False, f"  {d.metric}: {d.formula[:76]}"))
    for lim in limitations:
        lines_stream.append((False, f"  Note: {lim[:82]}"))

    per_page = 42
    pages_lines = [
        lines_stream[i : i + per_page] for i in range(0, max(1, len(lines_stream)), per_page)
    ]
    total_pages = len(pages_lines)

    objects: list[bytes] = []

    def add_obj(body: str | bytes) -> int:
        raw = body.encode("latin-1") if isinstance(body, str) else body
        objects.append(raw)
        return len(objects)

    f_regular_id = add_obj("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>")
    f_bold_id = add_obj("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>")

    page_ids: list[int] = []
    content_ids: list[int] = []
    pages_placeholder_idx = add_obj("")  # patched once page IDs known

    for p_idx, p_lines in enumerate(pages_lines, start=1):
        stream_cmds = ["BT", "/F2 11 Tf", "40 760 Td"]
        y_pos = 760
        for is_bold, text in p_lines:
            font = "/F2" if is_bold else "/F1"
            size = "10" if is_bold else "9"
            stream_cmds.append(f"1 0 0 1 40 {y_pos} Tm {font} {size} Tf ({_pdf_escape(text)}) Tj")
            y_pos -= 16
        footer = (
            f"PulseCamp Health Confidential Operational Analytics   |   "
            f"Page {p_idx} of {total_pages}"
        )
        stream_cmds.append(f"1 0 0 1 40 32 Tm /F1 8 Tf ({_pdf_escape(footer)}) Tj")
        stream_cmds.append("ET")
        stream_bytes = "\n".join(stream_cmds).encode("latin-1")
        cid = add_obj(
            f"<< /Length {len(stream_bytes)} >>\nstream\n".encode("latin-1")
            + stream_bytes
            + b"\nendstream"
        )
        content_ids.append(cid)
        pid = add_obj(
            f"<< /Type /Page /Parent {pages_placeholder_idx} 0 R "
            f"/MediaBox [0 0 612 792] "
            f"/Resources << /Font << /F1 {f_regular_id} 0 R /F2 {f_bold_id} 0 R >> >> "
            f"/Contents {cid} 0 R >>"
        )
        page_ids.append(pid)

    kids_str = " ".join(f"{pid} 0 R" for pid in page_ids)
    objects[pages_placeholder_idx - 1] = (
        f"<< /Type /Pages /Kids [{kids_str}] /Count {len(page_ids)} >>".encode("latin-1")
    )
    catalog_id = add_obj(f"<< /Type /Catalog /Pages {pages_placeholder_idx} 0 R >>")

    buf = io.BytesIO()
    buf.write(b"%PDF-1.4\n%\xe2\xe3\xcf\xd3\n")
    offsets: list[int] = [0]
    for idx, obj in enumerate(objects, start=1):
        offsets.append(buf.tell())
        buf.write(f"{idx} 0 obj\n".encode("latin-1"))
        buf.write(obj)
        buf.write(b"\nendobj\n")

    xref_pos = buf.tell()
    buf.write(f"xref\n0 {len(objects) + 1}\n".encode("latin-1"))
    buf.write(b"0000000000 65535 f \n")
    for off in offsets[1:]:
        buf.write(f"{off:010d} 00000 n \n".encode("latin-1"))
    buf.write(
        f"trailer\n<< /Size {len(objects) + 1} /Root {catalog_id} 0 R >>\n"
        f"startxref\n{xref_pos}\n%%EOF\n".encode("latin-1")
    )
    return buf.getvalue()


def _col_letter(idx: int) -> str:
    res = ""
    n = idx
    while n > 0:
        n, rem = divmod(n - 1, 26)
        res = chr(65 + rem) + res
    return res


def _build_sheet_xml(rows: list[list[object]]) -> bytes:
    lines = [
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
        '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>',
    ]
    for r_idx, row in enumerate(rows, start=1):
        lines.append(f'<row r="{r_idx}">')
        for c_idx, cell in enumerate(row, start=1):
            ref = f"{_col_letter(c_idx)}{r_idx}"
            if isinstance(cell, (int, float)) and not isinstance(cell, bool):
                lines.append(f'<c r="{ref}" t="n"><v>{cell}</v></c>')
            else:
                safe = xml_escape(sanitize_spreadsheet_cell(cell))
                lines.append(f'<c r="{ref}" t="inlineStr"><is><t>{safe}</t></is></c>')
        lines.append("</row>")
    lines.append("</sheetData></worksheet>")
    return "".join(lines).encode("utf-8")


def build_valid_xlsx_bytes(
    *,
    title: str,
    generated_at: datetime,
    filter_summary: str,
    summary_pairs: list[tuple[str, str]],
    headers: list[str],
    rows: list[list[str]],
    definitions: list[MetricDefinitionItem],
) -> bytes:
    """Generate a valid multi-sheet OOXML .xlsx spreadsheet safely escaped against formulas."""
    summary_rows: list[list[object]] = [
        ["PulseCamp Health - Analytics Report", title],
        ["Generated UTC", generated_at.strftime("%Y-%m-%d %H:%M:%S UTC")],
        ["Filters", filter_summary],
        [],
        ["Summary Metric", "Value"],
        *[[k, v] for k, v in summary_pairs],
        [],
        ["Metric Definition", "Formula", "Exclusions & Notes"],
        *[[d.metric, d.formula, d.exclusions_and_notes] for d in definitions],
    ]
    data_rows: list[list[object]] = [list(headers), *[list(r) for r in rows]]

    ct_prefix = "application/vnd.openxmlformats-officedocument.spreadsheetml"
    rel_prefix = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
    pkg_rel = "application/vnd.openxmlformats-package.relationships+xml"
    content_types = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
        f'<Default Extension="rels" ContentType="{pkg_rel}"/>'
        '<Default Extension="xml" ContentType="application/xml"/>'
        f'<Override PartName="/xl/workbook.xml" ContentType="{ct_prefix}.sheet.main+xml"/>'
        f'<Override PartName="/xl/worksheets/sheet1.xml" ContentType="{ct_prefix}.worksheet+xml"/>'
        f'<Override PartName="/xl/worksheets/sheet2.xml" ContentType="{ct_prefix}.worksheet+xml"/>'
        "</Types>"
    )
    rels = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        f'<Relationship Id="rId1" Type="{rel_prefix}/officeDocument" Target="xl/workbook.xml"/>'
        "</Relationships>"
    )
    workbook = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" '
        'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
        "<sheets>"
        '<sheet name="Summary" sheetId="1" r:id="rId1"/>'
        '<sheet name="ReportData" sheetId="2" r:id="rId2"/>'
        "</sheets></workbook>"
    )
    wb_rels = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        f'<Relationship Id="rId1" Type="{rel_prefix}/worksheet" Target="worksheets/sheet1.xml"/>'
        f'<Relationship Id="rId2" Type="{rel_prefix}/worksheet" Target="worksheets/sheet2.xml"/>'
        "</Relationships>"
    )

    out = io.BytesIO()
    with zipfile.ZipFile(out, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("[Content_Types].xml", content_types)
        zf.writestr("_rels/.rels", rels)
        zf.writestr("xl/workbook.xml", workbook)
        zf.writestr("xl/_rels/workbook.xml.rels", wb_rels)
        zf.writestr("xl/worksheets/sheet1.xml", _build_sheet_xml(summary_rows))
        zf.writestr("xl/worksheets/sheet2.xml", _build_sheet_xml(data_rows))
    return out.getvalue()


def build_safe_csv_bytes(
    *,
    title: str,
    generated_at: datetime,
    filter_summary: str,
    summary_pairs: list[tuple[str, str]],
    headers: list[str],
    rows: list[list[str]],
    definitions: list[MetricDefinitionItem],
) -> bytes:
    """Write RFC 4180 CSV with strict spreadsheet formula injection neutralization."""
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(["PulseCamp Health Report", sanitize_spreadsheet_cell(title)])
    writer.writerow(["Generated UTC", generated_at.strftime("%Y-%m-%d %H:%M:%S UTC")])
    writer.writerow(["Filters", sanitize_spreadsheet_cell(filter_summary)])
    writer.writerow([])
    writer.writerow(["Summary Metric", "Value"])
    for k, v in summary_pairs:
        writer.writerow([sanitize_spreadsheet_cell(k), sanitize_spreadsheet_cell(v)])
    writer.writerow([])
    writer.writerow([sanitize_spreadsheet_cell(h) for h in headers])
    for r in rows:
        writer.writerow([sanitize_spreadsheet_cell(c) for c in r])
    writer.writerow([])
    writer.writerow(["Metric Definition", "Formula", "Notes"])
    for d in definitions:
        writer.writerow(
            [
                sanitize_spreadsheet_cell(d.metric),
                sanitize_spreadsheet_cell(d.formula),
                sanitize_spreadsheet_cell(d.exclusions_and_notes),
            ]
        )
    return buf.getvalue().encode("utf-8")


async def _collect_report_dataset(
    db: AsyncSession,
    report_type: AnalyticsReportType,
    f: AnalyticsFilterEcho,
    *,
    sort_dir: str,
    max_rows: int,
) -> tuple[
    list[tuple[str, str]],
    list[str],
    list[list[str]],
    list[dict],
    list[MetricDefinitionItem],
    list[str],
]:
    summary: list[tuple[str, str]] = []
    headers: list[str] = []
    rows: list[list[str]] = []
    dict_rows: list[dict] = []
    defs: list[MetricDefinitionItem] = []
    notes: list[str] = []

    if report_type == AnalyticsReportType.HEALTH_CAMPS:
        res = await get_health_camp_analytics(db, f)
        summary = [
            ("Total Camps", str(res.total_camps)),
            ("Active Camps", str(res.active_camps)),
            ("Completed Camps", str(res.completed_camps)),
            ("Valid Registrations", str(res.total_valid_registrations)),
            ("Camp Attendance", str(res.camp_attendance)),
            (
                "Capacity Utilization %",
                f"{res.registration_capacity_utilization_percent}%"
                if res.registration_capacity_utilization_percent is not None
                else "N/A",
            ),
        ]
        headers = [
            "Camp",
            "Location",
            "Status",
            "Capacity",
            "Registrations",
            "Attended",
            "Utilization %",
        ]
        for c in res.camp_performance:
            u = (
                f"{c.capacity_utilization_percent}%"
                if c.capacity_utilization_percent is not None
                else "N/A"
            )
            rows.append(
                [
                    c.title,
                    c.location_name,
                    c.status,
                    str(c.max_capacity),
                    str(c.valid_registrations),
                    str(c.attended_count),
                    u,
                ]
            )
            dict_rows.append(c.model_dump())
        defs = res.metric_definitions
        notes = res.data_quality_notes
    elif report_type == AnalyticsReportType.PATIENTS:
        res = await get_patient_analytics(db, f)
        summary = [
            ("Total Registered Patients", str(res.total_registered_patients)),
            ("New Registrations", str(res.new_patient_registrations)),
            ("Camp Participation", str(res.camp_participation_unique_patients)),
            ("Appointment Participation", str(res.appointment_participation_unique_patients)),
        ]
        headers = ["City / Cohort (k>=5)", "Patient Count"]
        for co in res.city_cohort_distribution:
            rows.append([co.label, str(co.count)])
            dict_rows.append(co.model_dump())
        defs = res.metric_definitions
        notes = res.privacy_notes
    elif report_type == AnalyticsReportType.APPOINTMENTS:
        res = await get_appointment_analytics(db, f)
        summary = [
            ("Total Appointments", str(res.total_appointments)),
            ("Completed", str(res.completed_appointments)),
            ("Cancelled", str(res.cancelled_appointments)),
            ("No-Show", str(res.no_show_appointments)),
            (
                "Avg Lead Time (Hrs)",
                str(res.avg_booking_lead_time_hours)
                if res.avg_booking_lead_time_hours is not None
                else "N/A",
            ),
        ]
        headers = ["Camp", "Appointments"]
        for cv in res.camp_volume:
            rows.append([cv.label, str(cv.count)])
            dict_rows.append(cv.model_dump())
        defs = res.metric_definitions
        notes = res.data_quality_notes
    elif report_type == AnalyticsReportType.DOCTORS:
        res = await get_doctor_analytics(db, f)
        summary = [
            ("Total Doctors", str(res.total_doctors)),
            ("Verified Doctors", str(res.verified_doctors)),
            ("Assigned Doctors", str(res.assigned_camp_doctors)),
            ("Appointment Workload", str(res.appointment_workload)),
            ("Completed Consultations", str(res.completed_consultations)),
        ]
        headers = [
            "Doctor",
            "Specialization",
            "Assigned Camps",
            "Appointments",
            "Completed Consults",
        ]
        for w in res.workloads:
            rows.append(
                [
                    w.doctor_name,
                    w.specialization,
                    str(w.assigned_camps),
                    str(w.appointments_in_range),
                    str(w.completed_consultations),
                ]
            )
            dict_rows.append(w.model_dump())
        defs = res.metric_definitions
        notes = res.notes
    elif report_type == AnalyticsReportType.VOLUNTEERS:
        res = await get_volunteer_analytics(db, f)
        summary = [
            ("Total Volunteers", str(res.total_volunteers)),
            ("Assigned Volunteers", str(res.assigned_volunteers)),
            ("Attendance Records", str(res.attendance_records)),
            ("Completed Tasks", f"{res.completed_tasks}/{res.total_tasks}"),
        ]
        headers = ["Camp Coverage / Metric", "Count"]
        for cc in res.camp_coverage:
            rows.append([cc.label, str(cc.count)])
            dict_rows.append(cc.model_dump())
        defs = res.metric_definitions
    elif report_type == AnalyticsReportType.ORGANIZERS:
        res = await get_organizer_analytics_summary(db, f)
        summary = [
            ("Camps Created", str(res.total_camps_created)),
            ("Camps Completed", str(res.total_camps_completed)),
            ("Registrations", str(res.total_registrations)),
            ("Open Issues", str(res.open_issues)),
        ]
        headers = [
            "Organization",
            "Camps Created",
            "Completed",
            "Registrations",
            "Attendance",
            "Open Issues",
        ]
        for org in res.organizations:
            rows.append(
                [
                    org.organization_name,
                    str(org.camps_created),
                    str(org.camps_completed),
                    str(org.registrations),
                    str(org.attendance),
                    str(org.open_issues),
                ]
            )
            dict_rows.append(org.model_dump())
        defs = res.metric_definitions
    elif report_type in (AnalyticsReportType.CONSULTATIONS, AnalyticsReportType.PRESCRIPTIONS):
        res = await get_clinical_ops_analytics(db, f)
        summary = [
            ("Consultations", str(res.consultation_count)),
            ("Completed Consultations", str(res.completed_consultations)),
            ("Pending Documentation", str(res.pending_documentation)),
            ("Prescriptions Issued", str(res.prescription_issued_count)),
            ("Prescriptions Amended", str(res.prescription_amended_count)),
            ("Prescriptions Cancelled", str(res.prescription_cancelled_count)),
        ]
        headers = ["Metric", "Operational Count"]
        for label, val in summary:
            rows.append([label, val])
            dict_rows.append({"metric": label, "count": int(val)})
        defs = res.metric_definitions
        notes = [res.privacy_notice]
    elif report_type == AnalyticsReportType.ATTENDANCE:
        res = await get_attendance_analytics(db, f)
        summary = [
            ("Active Passes", str(res.total_active_passes)),
            ("Used Passes", str(res.used_passes)),
            ("QR Check-Ins", str(res.qr_checkins)),
            ("Manual Check-Ins", str(res.manual_checkins)),
            ("Attended Registrations", str(res.total_attended_registrations)),
        ]
        headers = ["Queue Stage", "Registrations"]
        for q in res.queue_distribution:
            rows.append([q.label, str(q.count)])
            dict_rows.append(q.model_dump())
        defs = res.metric_definitions
    else:
        res = await get_command_center_overview(db, f)
        summary = [
            ("Total Camps", str(res.total_camps)),
            ("Valid Registrations", str(res.total_registrations)),
            ("Camp Attendance", str(res.total_attendance)),
            ("Total Appointments", str(res.total_appointments)),
            ("Completed Appointments", str(res.completed_appointments)),
        ]
        headers = ["Date", "Registrations"]
        for pt in res.registration_trends:
            rows.append([pt.date, str(pt.count)])
            dict_rows.append(pt.model_dump())
        defs = res.metric_definitions
        notes = res.data_quality_notes

    if sort_dir == "asc" and len(rows) > 1:
        rows = list(reversed(rows))
        dict_rows = list(reversed(dict_rows))

    if len(rows) > max_rows:
        notes.append(f"Report rows truncated to safety limit of {max_rows} rows.")
        rows = rows[:max_rows]
        dict_rows = dict_rows[:max_rows]

    return summary, headers, rows, dict_rows, defs, notes


async def generate_custom_report(
    db: AsyncSession,
    actor: User,
    payload: CustomReportCreateRequest,
    *,
    ip_address: str | None = None,
) -> CustomReportItem:
    """Validate permissions, build report artifact, persist SHA-256 & private storage file."""
    cfg = _effective_settings()
    f = await validate_analytics_scope(
        db,
        actor,
        preset=payload.preset,
        date_from=payload.date_from,
        date_to=payload.date_to,
        location_id=payload.location_id,
        camp_id=payload.camp_id,
        organization_id=payload.organization_id,
        ip_address=ip_address,
    )

    summary, headers, rows, dict_rows, defs, notes = await _collect_report_dataset(
        db,
        payload.report_type,
        f,
        sort_dir=payload.sort_dir,
        max_rows=cfg.analytics_max_export_rows,
    )

    now = datetime.now(UTC)
    ref = f"RPT-{uuid4().hex[:8].upper()}"
    filter_desc = (
        f"{f.preset.value} ({f.start_utc.date().isoformat()} to {f.end_utc.date().isoformat()})"
    )

    ext = payload.output_format.value.lower()
    if payload.output_format == AnalyticsReportFormat.CSV:
        raw_bytes = build_safe_csv_bytes(
            title=payload.title,
            generated_at=now,
            filter_summary=filter_desc,
            summary_pairs=summary,
            headers=headers,
            rows=rows,
            definitions=defs,
        )
    elif payload.output_format == AnalyticsReportFormat.XLSX:
        raw_bytes = build_valid_xlsx_bytes(
            title=payload.title,
            generated_at=now,
            filter_summary=filter_desc,
            summary_pairs=summary,
            headers=headers,
            rows=rows,
            definitions=defs,
        )
    elif payload.output_format == AnalyticsReportFormat.PDF:
        raw_bytes = build_valid_pdf_bytes(
            title=payload.title,
            generated_at=now,
            filter_summary=filter_desc,
            summary_pairs=summary,
            headers=headers,
            rows=rows,
            definitions=defs,
            limitations=notes,
        )
    else:
        raw_bytes = json.dumps(
            {
                "report_reference": ref,
                "title": payload.title,
                "generated_at": now.isoformat(),
                "filters": filter_desc,
                "summary": dict(summary),
                "rows": dict_rows,
                "metric_definitions": [d.model_dump() for d in defs],
                "limitations": notes,
            },
            indent=2,
        ).encode("utf-8")

    if len(raw_bytes) > cfg.analytics_max_file_bytes:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail="Generated report exceeds maximum export file size limit.",
        )

    storage_key = f"{uuid4().hex}_{ref}.{ext}"
    path = _resolve_safe_report_path(storage_key)
    path.write_bytes(raw_bytes)
    checksum = hashlib.sha256(raw_bytes).hexdigest()

    report_row = AnalyticsReport(
        report_reference=ref,
        owner_user_id=actor.id,
        owner_role=actor.role.value,
        organization_id=f.organization_id,
        title=payload.title.strip(),
        report_type=payload.report_type,
        output_format=payload.output_format,
        filters_json=f.model_dump_json(),
        selected_metrics_json=json.dumps(payload.selected_metrics),
        group_by=payload.group_by,
        sort_by=payload.sort_by,
        sort_dir=payload.sort_dir,
        status=AnalyticsReportStatus.GENERATED,
        row_count=len(rows),
        file_size_bytes=len(raw_bytes),
        storage_key=storage_key,
        sha256_checksum=checksum,
        generated_at=now,
    )
    db.add(report_row)
    await db.flush()
    await record_audit(
        db,
        action="ANALYTICS_REPORT_GENERATED",
        resource_type="analytics_report",
        resource_id=str(report_row.id),
        outcome="SUCCESS",
        actor_id=actor.id,
        actor_role=actor.role.value,
        ip_address=ip_address,
        detail=(
            f"type={payload.report_type.value}, "
            f"fmt={payload.output_format.value}, rows={len(rows)}"
        ),
    )
    await db.commit()
    await db.refresh(report_row)

    return CustomReportItem(
        id=report_row.id,
        report_reference=report_row.report_reference,
        owner_user_id=report_row.owner_user_id,
        owner_role=report_row.owner_role,
        organization_id=report_row.organization_id,
        title=report_row.title,
        report_type=report_row.report_type,
        output_format=report_row.output_format,
        status=report_row.status,
        row_count=report_row.row_count,
        file_size_bytes=report_row.file_size_bytes,
        sha256_checksum=report_row.sha256_checksum,
        error_detail=report_row.error_detail,
        generated_at=report_row.generated_at,
        created_at=report_row.created_at,
        preview_rows=dict_rows[:15],
        metric_definitions=defs,
    )


async def list_reports_for_actor(
    db: AsyncSession, actor: User, *, page: int = 1, page_size: int = 20
) -> PaginatedReportsResponse:
    """List paginated report exports owned by actor/org (Admin sees all platform exports)."""
    stmt = select(AnalyticsReport)
    if actor.role == UserRole.ORGANIZER:
        stmt = stmt.where(
            (AnalyticsReport.owner_user_id == actor.id)
            | (AnalyticsReport.organization_id == actor.id)
        )
    elif actor.role != UserRole.ADMIN:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied.")

    all_rows = (await db.execute(stmt.order_by(desc(AnalyticsReport.created_at)))).scalars().all()
    total = len(all_rows)
    total_pages = max(1, math.ceil(total / page_size))
    offset = (page - 1) * page_size
    page_rows = all_rows[offset : offset + page_size]

    return PaginatedReportsResponse(
        items=[
            CustomReportItem(
                id=r.id,
                report_reference=r.report_reference,
                owner_user_id=r.owner_user_id,
                owner_role=r.owner_role,
                organization_id=r.organization_id,
                title=r.title,
                report_type=r.report_type,
                output_format=r.output_format,
                status=r.status,
                row_count=r.row_count,
                file_size_bytes=r.file_size_bytes,
                sha256_checksum=r.sha256_checksum,
                error_detail=r.error_detail,
                generated_at=r.generated_at,
                created_at=r.created_at,
            )
            for r in page_rows
        ],
        total=total,
        page=page,
        page_size=page_size,
        total_pages=total_pages,
    )


async def _load_authorized_report(
    db: AsyncSession, actor: User, report_id: UUID, ip_address: str | None
) -> AnalyticsReport:
    report = (
        await db.execute(select(AnalyticsReport).where(AnalyticsReport.id == report_id))
    ).scalar_one_or_none()
    if report is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Analytics report not found."
        )
    allowed = actor.role == UserRole.ADMIN or (
        actor.role == UserRole.ORGANIZER
        and (report.owner_user_id == actor.id or report.organization_id == actor.id)
    )
    if not allowed:
        await record_audit(
            db,
            action="ANALYTICS_EXPORT_IDOR_BLOCKED",
            resource_type="analytics_report",
            resource_id=str(report_id),
            outcome="DENIED",
            actor_id=actor.id,
            actor_role=actor.role.value,
            ip_address=ip_address,
            detail="Blocked unauthorized report metadata/download attempt.",
        )
        await db.commit()
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You are not authorized to access this report.",
        )
    return report


async def get_report_detail(
    db: AsyncSession, actor: User, report_id: UUID, ip_address: str | None
) -> CustomReportItem:
    r = await _load_authorized_report(db, actor, report_id, ip_address)
    return CustomReportItem(
        id=r.id,
        report_reference=r.report_reference,
        owner_user_id=r.owner_user_id,
        owner_role=r.owner_role,
        organization_id=r.organization_id,
        title=r.title,
        report_type=r.report_type,
        output_format=r.output_format,
        status=r.status,
        row_count=r.row_count,
        file_size_bytes=r.file_size_bytes,
        sha256_checksum=r.sha256_checksum,
        error_detail=r.error_detail,
        generated_at=r.generated_at,
        created_at=r.created_at,
    )


async def download_report_bytes(
    db: AsyncSession, actor: User, report_id: UUID, ip_address: str | None
) -> tuple[bytes, str, str]:
    """Read generated export artifact strictly after authorization & audit logging."""
    report = await _load_authorized_report(db, actor, report_id, ip_address)
    if not report.storage_key or report.status != AnalyticsReportStatus.GENERATED:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Export file has not been generated cleanly.",
        )
    path = _resolve_safe_report_path(report.storage_key)
    if not path.exists():
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Export file missing from private report storage.",
        )

    raw = path.read_bytes()
    mime_map = {
        AnalyticsReportFormat.CSV: "text/csv; charset=utf-8",
        AnalyticsReportFormat.PDF: "application/pdf",
        AnalyticsReportFormat.XLSX: (
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        ),
        AnalyticsReportFormat.JSON: "application/json",
    }
    ext = report.output_format.value.lower()
    filename = f"{report.report_reference.lower()}.{ext}"

    await record_audit(
        db,
        action="ANALYTICS_REPORT_DOWNLOADED",
        resource_type="analytics_report",
        resource_id=str(report.id),
        outcome="SUCCESS",
        actor_id=actor.id,
        actor_role=actor.role.value,
        ip_address=ip_address,
    )
    await db.commit()
    return raw, mime_map[report.output_format], filename


def _cadence_next_run(cadence: ReportScheduleCadence, from_dt: datetime) -> datetime:
    if cadence == ReportScheduleCadence.DAILY:
        return from_dt + timedelta(days=1)
    if cadence == ReportScheduleCadence.WEEKLY:
        return from_dt + timedelta(days=7)
    return from_dt + timedelta(days=30)


def _window_key(schedule_id: UUID, cadence: ReportScheduleCadence, dt: datetime) -> str:
    if cadence == ReportScheduleCadence.DAILY:
        stamp = dt.strftime("%Y-%m-%d")
    elif cadence == ReportScheduleCadence.WEEKLY:
        iso_year, iso_week, _ = dt.isocalendar()
        stamp = f"{iso_year}-W{iso_week:02d}"
    else:
        stamp = dt.strftime("%Y-%m")
    return f"{schedule_id}:{cadence.value}:{stamp}"


async def create_scheduled_report(
    db: AsyncSession,
    actor: User,
    payload: ScheduledReportCreateRequest,
    ip_address: str | None = None,
) -> ScheduledReportItem:
    """Persist a recurring report schedule bounded strictly to Admin/Org permissions."""
    f = await validate_analytics_scope(
        db,
        actor,
        organization_id=payload.organization_id,
        ip_address=ip_address,
    )
    now = datetime.now(UTC)
    cfg = ScheduledReportConfig(
        owner_user_id=actor.id,
        owner_role=actor.role.value,
        organization_id=f.organization_id,
        title=payload.title.strip(),
        report_type=payload.report_type,
        cadence=payload.cadence,
        output_format=payload.output_format,
        filters_json=f.model_dump_json(),
        is_active=True,
        next_run_at=now,  # ready on initial sweep cleanly
    )
    db.add(cfg)
    await db.commit()
    await db.refresh(cfg)
    return ScheduledReportItem(
        id=cfg.id,
        title=cfg.title,
        report_type=cfg.report_type,
        cadence=cfg.cadence,
        output_format=cfg.output_format,
        is_active=cfg.is_active,
        next_run_at=cfg.next_run_at,
        last_run_at=cfg.last_run_at,
        last_status=cfg.last_status,
        last_error=cfg.last_error,
    )


async def list_scheduled_reports(db: AsyncSession, actor: User) -> list[ScheduledReportItem]:
    """List recurring report configurations belonging to the actor/org."""
    stmt = select(ScheduledReportConfig)
    if actor.role == UserRole.ORGANIZER:
        stmt = stmt.where(ScheduledReportConfig.owner_user_id == actor.id)
    rows = (await db.execute(stmt.order_by(desc(ScheduledReportConfig.created_at)))).scalars().all()
    return [
        ScheduledReportItem(
            id=r.id,
            title=r.title,
            report_type=r.report_type,
            cadence=r.cadence,
            output_format=r.output_format,
            is_active=r.is_active,
            next_run_at=r.next_run_at,
            last_run_at=r.last_run_at,
            last_status=r.last_status,
            last_error=r.last_error,
        )
        for r in rows
    ]


async def run_scheduled_reports_sweep(
    db: AsyncSession, actor: User, ip_address: str | None = None
) -> ScheduledReportSweepResponse:
    """Execute due recurring report schedules cleanly with unique window-key idempotency."""
    if actor.role not in (UserRole.ADMIN, UserRole.ORGANIZER):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only Admins or Organizers may run scheduled reports.",
        )

    now = datetime.now(UTC)
    stmt = select(ScheduledReportConfig).where(ScheduledReportConfig.is_active.is_(True))
    if actor.role == UserRole.ORGANIZER:
        stmt = stmt.where(ScheduledReportConfig.owner_user_id == actor.id)

    configs = (await db.execute(stmt)).scalars().all()
    generated = 0
    skipped = 0
    failed = 0

    for sc in configs:
        wkey = _window_key(sc.id, sc.cadence, now)
        existing_run = (
            await db.execute(
                select(ScheduledReportRun).where(ScheduledReportRun.run_window_key == wkey)
            )
        ).scalar_one_or_none()
        if existing_run is not None:
            skipped += 1
            continue

        owner = (
            await db.execute(select(User).where(User.id == sc.owner_user_id))
        ).scalar_one_or_none()
        if owner is None:
            skipped += 1
            continue

        try:
            preset = (
                AnalyticsDatePreset.TODAY
                if sc.cadence == ReportScheduleCadence.DAILY
                else AnalyticsDatePreset.LAST_7_DAYS
                if sc.cadence == ReportScheduleCadence.WEEKLY
                else AnalyticsDatePreset.LAST_30_DAYS
            )
            created = await generate_custom_report(
                db,
                owner,
                CustomReportCreateRequest(
                    title=f"[Scheduled {sc.cadence.value}] {sc.title}",
                    report_type=sc.report_type,
                    output_format=sc.output_format,
                    preset=preset,
                    organization_id=sc.organization_id,
                ),
                ip_address=ip_address,
            )
            db.add(
                ScheduledReportRun(
                    schedule_id=sc.id,
                    run_window_key=wkey,
                    report_id=created.id,
                    status="SUCCESS",
                    executed_at=now,
                )
            )
            sc.last_run_at = now
            sc.next_run_at = _cadence_next_run(sc.cadence, now)
            sc.last_status = "SUCCESS"
            sc.last_error = None
            generated += 1
        except Exception as exc:
            db.add(
                ScheduledReportRun(
                    schedule_id=sc.id,
                    run_window_key=wkey,
                    report_id=None,
                    status="FAILED",
                    error_detail=str(exc)[:240],
                    executed_at=now,
                )
            )
            sc.last_run_at = now
            sc.last_status = "FAILED"
            sc.last_error = str(exc)[:240]
            failed += 1
        await db.commit()

    return ScheduledReportSweepResponse(
        processed_schedules=len(configs),
        generated_count=generated,
        skipped_duplicate_window_count=skipped,
        failed_count=failed,
    )
