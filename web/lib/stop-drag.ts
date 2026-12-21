/**
 * Spread onto interactive elements inside a draggable so dnd-kit's Mouse/Touch/Keyboard
 * sensors (attached via React handlers on the draggable) don't start a drag from them.
 */
export const stopDrag = {
  onMouseDown: (e: React.SyntheticEvent) => e.stopPropagation(),
  onTouchStart: (e: React.SyntheticEvent) => e.stopPropagation(),
  onPointerDown: (e: React.SyntheticEvent) => e.stopPropagation(),
  onKeyDown: (e: React.SyntheticEvent) => e.stopPropagation(),
};
