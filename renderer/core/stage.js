'use strict';
// ---------- the stage: where the picture lives while you browse ----------
// Orbyt has one player in four shapes: full, docked in a stage on the page, a mini player in the corner,
// or popped out over other apps. A screen offers a place for the picture with Stage.mount(el). While something
// plays and the player is not full, the picture sits exactly over that element and follows it as the page
// moves; when no screen offers a place, it rests in the corner.
//
// The picture is a native window on top of the page, so nothing on the page can be drawn over it. Keep a
// stage free of your own overlays; dialogs, menus and the command bar are handled here for everyone.
const Stage = {
  slots: [],
  // el: an empty box in the shape the picture should take (16:9 looks best), holding artwork for when
  // nothing plays. Returns { unmount() }. Leaving the screen unmounts it for you.
  mount(el, opts = {}) {
    const slot = { el, opts, unmount: () => { const i = Stage.slots.indexOf(slot); if (i >= 0) Stage.slots.splice(i, 1); el.classList.remove('stage-slot'); Stage.sync(); } };
    el.classList.add('stage-slot');
    Stage.slots.push(slot);
    onLeave(slot.unmount);
    Stage.sync();
    return slot;
  },
  // Starts a channel in the stage instead of full screen: Stage.preview(channels, index, { muted: true }).
  // Answers false when there is no stage on screen or previews are switched off; the caller then just shows artwork.
  preview() { return false; },
  // Makes the docked or mini picture full again.
  expand() { if (S.playing) orbyt.x('stage.expand').catch(() => {}); },
  // True while the picture is docked on the page.
  get docked() { return false; },
  sync() {},
};
