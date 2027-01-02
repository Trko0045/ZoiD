// No pinch zoom on any page. iPhones ignore the page's own setting, so the gesture is stopped here too.
for (const type of ["gesturestart", "gesturechange"]) {
  document.addEventListener(type, e => e.preventDefault(), { passive: false });
}
