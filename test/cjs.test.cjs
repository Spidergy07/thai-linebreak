const { test } = require('node:test');
const assert = require('node:assert/strict');
const lib = require('thai-linebreak');

test('the CommonJS build exports the same API', () => {
  assert.deepEqual(Object.keys(lib).sort(), ['ZWSP', 'createThaiHyphenationCallback', 'insertBreaks', 'segmentThai', 'thaiHyphenationCallback', 'thaiPdfmake']);
  assert.equal(lib.insertBreaks('สวัสดีครับ', { separator: '|' }), 'สวัสดี|ครับ');
  assert.deepEqual(lib.thaiHyphenationCallback('สวัสดีครับ'), ['สวัสดี', '', 'ครับ']);
});
