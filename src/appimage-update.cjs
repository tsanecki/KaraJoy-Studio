'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

function inspect(file) {
  if (!path.isAbsolute(file)) throw Error('Invalid AppImage path');
  const st = fs.lstatSync(file);
  if (!st.isFile() || st.uid !== process.getuid()) throw Error('Expected own AppImage');
  fs.accessSync(path.dirname(file), fs.constants.W_OK | fs.constants.X_OK);
  return st;
}

// Keep the original in place until the complete replacement is on the same filesystem.
function replace(image, source, expected, original) {
  const temp = fs.mkdtempSync(path.join(path.dirname(image), '.karajoy-studio-'));
  const next = path.join(temp,'next');
  try {
    fs.copyFileSync(source,next,fs.constants.COPYFILE_EXCL);
    fs.chmodSync(next,(original.mode & 0o777) | 0o100);
    const fd = fs.openSync(next,'r');
    try {
      const buf = Buffer.allocUnsafe(1024*1024);
      const hash = crypto.createHash('sha512');
      let n;
      while ((n = fs.readSync(fd,buf,0,buf.length,null)) > 0) hash.update(buf.subarray(0,n));
      if (hash.digest('base64') !== expected) throw Error('Invalid AppImage checksum');
      fs.fsyncSync(fd);
    } finally { fs.closeSync(fd); }
    const now = inspect(image);
    if (now.dev !== original.dev || now.ino !== original.ino || now.mtimeMs !== original.mtimeMs)
      throw Error('AppImage changed during session');
    fs.renameSync(next,image);
  } finally { fs.rmSync(temp,{recursive:true,force:true}); }
}
module.exports = {inspect,replace};
