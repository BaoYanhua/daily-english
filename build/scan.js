const fs = require("fs");
const file = process.argv[2];
const lines = fs.readFileSync(file, "utf8").split(/\r?\n/);
let bad = 0;
lines.forEach((ln, i) => {
  // 跳过注释行
  if (/^\s*(\/\/|\*|\/\*)/.test(ln)) return;
  let n = 0;
  for (let k = 0; k < ln.length; k++) {
    if (ln[k] === '"' && ln[k - 1] !== '\\') n++;
  }
  if (n % 2 !== 0) { bad++; console.log((i + 1) + ': ' + ln.trim().slice(0, 150)); }
});
console.log(bad ? ('\n可疑行数: ' + bad) : '引号配平 OK');
