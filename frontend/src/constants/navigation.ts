export interface NavItem {
  label: string;
  href: string;
  badge?: string;
}

export const PRIMARY_NAV_ITEMS: NavItem[] = [
  { label: "Home", href: "/" },
  { label: "About", href: "/#about" },
  { label: "Healthcare Services", href: "/#services" },
  { label: "Health Camps", href: "/#camps" },
  { label: "Contact", href: "/#contact" },
];
