export type HapticPointer = 'touch' | 'pen' | 'mouse';

export function snapHaptic(
  enabled: boolean,
  pointer: HapticPointer,
  previousMarkerId?: string,
  markerId?: string,
  device: Pick<Navigator, 'vibrate'> | undefined = typeof navigator === 'undefined' ? undefined : navigator,
): void {
  if (!enabled || pointer === 'mouse' || !markerId || markerId === previousMarkerId ||
      typeof device?.vibrate !== 'function') return;

  try {
    device.vibrate(10);
  } catch {
    // Browsers may decline vibration independently of the drawing.
  }
}
