'use strict';

const assert = require('node:assert/strict');

// Read the element painting the amount, not its surrounding label.
module.exports = async function assertPrizeStyle(locator, won) {
  const style = await locator.evaluate(container => {
    const amount = container.querySelector('bdi, span') || container;
    const css = getComputedStyle(amount);
    return { text: amount.textContent.trim(), color: css.color, weight: Number(css.fontWeight),
      background: css.backgroundColor };
  });
  if (won) {
    assert.match(style.text, /^₪[\d,]+$/);
    assert.equal(style.color, 'rgb(74, 222, 128)', style.text);
    assert.ok(style.weight >= 800, style.text);
    assert.equal(style.background, 'rgba(0, 0, 0, 0)');
  } else {
    const [red, green, blue] = style.color.match(/\d+/g).map(Number);
    assert.ok(green <= Math.max(red, blue), style.text + ' must not look like a win');
  }
};
