function isEditable(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);
}

export function installCopyGuard() {
  const block = (e: Event) => {
    if (!isEditable(e.target)) e.preventDefault();
  };
  for (const name of ["copy", "cut", "contextmenu", "dragstart", "selectstart"]) {
    document.addEventListener(name, block);
  }
}
