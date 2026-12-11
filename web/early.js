/* Small date reader the screen scripts need while they load. */
window.parseDob = window.parseDob || (dob => { const m = /^([+-]?\d+)-(\d+)-(\d+)/.exec(dob || '') || []; return { y: +m[1] || 0, m: +m[2] || 1, d: +m[3] || 1 }; });
