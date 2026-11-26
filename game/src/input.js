// Keyboard and mouse: the stick is the arrow keys (or WASD), the throttle
// is Shift/Ctrl (or W/S), the mouse steers when the pointer is locked, and
// the rest are single keys. takeActions() drains one-shot keys; the held
// keys are read every step as an analogue stick.
export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_CAMERA = 4;
export const ACTION_RESTART = 8;
export const ACTION_MUTE = 16;
export const ACTION_DROP = 32;
export const ACTION_FLAPS = 64;
export const ACTION_MISSION_NEXT = 128;
export const ACTION_MISSION_PREV = 256;

export function createInput(canvas) {
  const held = new Set();
  let actions = 0;
  let mouseDX = 0;
  let mouseDY = 0;
  let pointerLocked = false;

  function keyCode(event) {
    return event.code;
  }

  function onKeyDown(event) {
    if (event.repeat) {
      held.add(keyCode(event));
      return;
    }
    held.add(keyCode(event));
    switch (event.code) {
      case 'Space':
      case 'Enter':
        actions |= ACTION_CONFIRM;
        event.preventDefault();
        break;
      case 'KeyP':
      case 'Escape':
        actions |= ACTION_PAUSE;
        break;
      case 'KeyC':
        actions |= ACTION_CAMERA;
        break;
      case 'KeyR':
        actions |= ACTION_RESTART;
        break;
      case 'KeyM':
        actions |= ACTION_MUTE;
        break;
      case 'KeyX':
        actions |= ACTION_DROP;
        break;
      case 'KeyF':
        actions |= ACTION_FLAPS;
        break;
      case 'ArrowRight':
      case 'ArrowLeft':
      case 'ArrowUp':
      case 'ArrowDown':
        event.preventDefault();
        break;
      default:
        break;
    }
  }

  function onKeyUp(event) {
    held.delete(keyCode(event));
  }

  function onMouseMove(event) {
    if (!pointerLocked) return;
    mouseDX += event.movementX || 0;
    mouseDY += event.movementY || 0;
  }

  function onMouseDown() {
    if (document.pointerLockElement !== canvas) {
      canvas.requestPointerLock?.();
    }
    actions |= ACTION_CONFIRM;
  }

  function onPointerLockChange() {
    pointerLocked = document.pointerLockElement === canvas;
  }

  function onBlur() {
    held.clear();
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);
  canvas.addEventListener('mousemove', onMouseMove);
  canvas.addEventListener('mousedown', onMouseDown);
  document.addEventListener('pointerlockchange', onPointerLockChange);

  // Analogue stick for this step: keys first, mouse nudges added on top.
  function stick() {
    let pitch = 0;
    let roll = 0;
    let throttle = 0;
    if (held.has('ArrowUp') || held.has('KeyW')) pitch += 1;
    if (held.has('ArrowDown') || held.has('KeyS')) pitch -= 1;
    if (held.has('ArrowLeft') || held.has('KeyA')) roll -= 1;
    if (held.has('ArrowRight') || held.has('KeyD')) roll += 1;
    if (held.has('ShiftLeft') || held.has('ShiftRight')) throttle += 1;
    if (held.has('ControlLeft') || held.has('ControlRight')) throttle -= 1;
    // Mouse: push to pitch and roll, then bleed it off so it never sticks.
    if (pointerLocked && (mouseDX !== 0 || mouseDY !== 0)) {
      roll += Math.max(-1, Math.min(1, mouseDX * 0.004));
      pitch -= Math.max(-1, Math.min(1, mouseDY * 0.004));
      mouseDX *= 0.6;
      mouseDY *= 0.6;
      if (Math.abs(mouseDX) < 0.5) mouseDX = 0;
      if (Math.abs(mouseDY) < 0.5) mouseDY = 0;
    }
    return {
      pitch, roll, throttle,
      brakes: held.has('KeyB'),
      flaps: held.has('KeyF'),
    };
  }

  function takeActions() {
    const taken = actions;
    actions = 0;
    return taken;
  }

  function destroy() {
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
    window.removeEventListener('blur', onBlur);
    canvas.removeEventListener('mousemove', onMouseMove);
    canvas.removeEventListener('mousedown', onMouseDown);
    document.removeEventListener('pointerlockchange', onPointerLockChange);
  }

  return { stick, takeActions, destroy, isPointerLocked: () => pointerLocked };
}
