let currentSelectionId = 0;

export function beginObjectSelection() {
  currentSelectionId += 1;
  return currentSelectionId;
}

export function isCurrentSelection(selectionId) {
  return selectionId === currentSelectionId;
}
