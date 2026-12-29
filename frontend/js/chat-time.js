// Use the same instant and Indian calendar date on every device, including for history.
(() => {
  const zone = 'Asia/Kolkata';
  const clock = new Intl.DateTimeFormat('en-US', {
    timeZone: zone, hour: '2-digit', minute: '2-digit', hour12: true
  });
  const calendar = new Intl.DateTimeFormat('en-GB', {
    timeZone: zone, day: '2-digit', month: '2-digit', year: '2-digit'
  });
  window.formatChatTime = function (message) {
    let ms = message.createdAt == null ? NaN : new Date(message.createdAt).getTime();
    // Some older MongoDB records may only have an ObjectId with a creation time.
    if (!Number.isFinite(ms) && /^[0-9a-f]{24}$/i.test(message._id || '')) {
      ms = parseInt(message._id.slice(0, 8), 16) * 1000;
    }
    if (!Number.isFinite(ms)) return message.time || '';
    return clock.format(ms).replace(/\s+/g, ' ') + ' · ' + calendar.format(ms);
  };
})();
