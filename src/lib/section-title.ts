const TITLE_TEMPLATE = "%s | Rhinos";

// A layout title replaces the inherited template unless it declares its own.
export function sectionTitle(title: string) {
  return { default: title, template: TITLE_TEMPLATE };
}
