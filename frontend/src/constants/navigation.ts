export interface NavItem {
  label: string;
  href: string;
  badge?: string;
}

export const PRIMARY_NAV_ITEMS: NavItem[] = [
  { label: "Home", href: "/" },
  { label: "About", href: "/#about" },
  { label: "Features", href: "/#features" },
  { label: "For Everyone", href: "/#for-everyone" },
  { label: "Contact", href: "/#contact" },
];
