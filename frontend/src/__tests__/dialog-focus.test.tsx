import { useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { Dialog } from "@/components/feedback/Dialog";
import { Input, Textarea } from "@/components/ui/FormControls";

function ControlledCampModalHarness({ onCloseSpy }: { onCloseSpy?: () => void }) {
  const [open, setOpen] = useState(true);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [specialties, setSpecialties] = useState("General Medicine");

  return (
    <Dialog
      open={open}
      onClose={() => {
        setOpen(false);
        onCloseSpy?.();
      }}
      title="Create Health Camp"
    >
      <form>
        <Input
          label="Camp Title"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
        <Textarea
          label="Description"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
        />
        <Input
          label="Specialties (comma-separated)"
          value={specialties}
          onChange={(e) => setSpecialties(e.target.value)}
        />
      </form>
    </Dialog>
  );
}

describe("Dialog focus stability with controlled inputs", () => {
  it("preserves input focus and field values across keystrokes when onClose is inline", async () => {
    vi.useFakeTimers();
    const onCloseSpy = vi.fn();
    render(<ControlledCampModalHarness onCloseSpy={onCloseSpy} />);

    // Allow initial mount focus timer (10ms) to settle
    await vi.advanceTimersByTimeAsync(20);

    const titleInput = screen.getByLabelText("Camp Title") as HTMLInputElement;
    const descInput = screen.getByLabelText("Description") as HTMLTextAreaElement;
    const specialtiesInput = screen.getByLabelText(
      "Specialties (comma-separated)"
    ) as HTMLInputElement;

    titleInput.focus();
    expect(document.activeElement).toBe(titleInput);

    for (const partial of ["C", "Ca", "Cam", "Camp"]) {
      fireEvent.change(titleInput, { target: { value: partial } });
      await vi.advanceTimersByTimeAsync(20);
      expect(document.activeElement).toBe(titleInput);
    }
    expect(titleInput.value).toBe("Camp");

    descInput.focus();
    expect(document.activeElement).toBe(descInput);
    fireEvent.change(descInput, { target: { value: "Free" } });
    await vi.advanceTimersByTimeAsync(20);
    fireEvent.change(descInput, { target: { value: "Free Cardiac Screening" } });
    await vi.advanceTimersByTimeAsync(20);
    expect(document.activeElement).toBe(descInput);
    expect(descInput.value).toBe("Free Cardiac Screening");
    expect(titleInput.value).toBe("Camp");
    expect(specialtiesInput.value).toBe("General Medicine");

    // Escape still invokes latest onClose
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onCloseSpy).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });
});
