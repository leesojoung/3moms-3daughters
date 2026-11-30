// 사용법: node build.js
// source/trip.html 을 비밀번호로 암호화해서 index.html 로 만듭니다.
// 비밀번호는 실행할 때 입력합니다(화면에 표시되지 않음). 파일이나 git에는 저장되지 않습니다.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const SRC = path.join(__dirname, 'source', 'trip.html');
const TPL = path.join(__dirname, 'template.html');
const OUT = path.join(__dirname, 'index.html');
const ITER = 600000;

let pending = '';
function ask(q) {
  return new Promise((resolve) => {
    const stdin = process.stdin;
    process.stdout.write(q);
    let pw = '';
    if (stdin.isTTY) stdin.setRawMode(true);
    stdin.setEncoding('utf8');
    const onData = (ch) => {
      for (let i = 0; i < ch.length; i++) {
        const c = ch[i];
        if (c === '\r' || c === '\n') {
          if (c === '\r' && ch[i + 1] === '\n') i++;
          if (stdin.isTTY) stdin.setRawMode(false);
          stdin.pause();
          stdin.removeListener('data', onData);
          pending = ch.slice(i + 1);
          process.stdout.write('\n');
          return resolve(pw);
        } else if (c === '﻿') {
          // PowerShell 파이프가 붙이는 BOM 무시
        } else if (c === '\u0003') {
          process.exit(1);
        } else if (c === '\u0008' || c === '\u007f') {
          if (pw.length) { pw = pw.slice(0, -1); process.stdout.write('\b \b'); }
        } else {
          pw += c; process.stdout.write('*');
        }
      }
    };
    stdin.on('data', onData);
    if (pending) { const p = pending; pending = ''; onData(p); }
    if (stdin.listenerCount('data')) stdin.resume();
  });
}

(async () => {
  let html = fs.readFileSync(SRC, 'utf8');
  // 비밀번호 화면이 커버 역할을 하므로, 열린 뒤 원래 커버는 바로 밀려나게 합니다.
  html = html.replace(/coverOut \.6s cubic-bezier\(\.7,0,\.25,1\) 1s forwards/, 'coverOut .6s cubic-bezier(.7,0,.25,1) .05s forwards');

  const pw = await ask('비밀번호: ');
  const pw2 = await ask('비밀번호 확인: ');
  if (!pw || pw !== pw2) { console.error('비밀번호가 비어 있거나 서로 다릅니다.'); process.exit(1); }
  if (pw.length < 8) console.warn('주의: 비밀번호가 짧으면 추측당하기 쉽습니다. 12자 이상을 권장해요.');

  const salt = crypto.randomBytes(16);
  const iv = crypto.randomBytes(12);
  const key = crypto.pbkdf2Sync(pw, salt, ITER, 32, 'sha256');
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const enc = Buffer.concat([cipher.update(html, 'utf8'), cipher.final(), cipher.getAuthTag()]);

  const payload = JSON.stringify({
    salt: salt.toString('base64'), iv: iv.toString('base64'), iter: ITER, data: enc.toString('base64'),
  });
  const tpl = fs.readFileSync(TPL, 'utf8');
  fs.writeFileSync(OUT, tpl.replace('/*PAYLOAD*/null', payload));
  console.log('완료: index.html (' + Math.round(fs.statSync(OUT).size / 1024) + ' KB)');
})();
