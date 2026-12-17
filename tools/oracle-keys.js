'use strict';
// Identity keys for the objects of a serialized file, for comparing two builds whose path ids differ:
// GameObjects by hierarchy path, components by GameObject + class + position, other objects by class + name.
const U = require('../converter/lib/unityfs');

function objectKeys(sf, classOf) {
  const objs = new Map(sf.objects.map(o => [o.pathID, { o, v: U.readObject(o, sf.le).value, cls: classOf(o) }]));
  const keys = new Map();
  const goOfTransform = new Map(); // transform path id -> GameObject path id
  for (const [id, x] of objs) if (x.o.classID === 1) for (const c of x.v.m_Component) {
    const t = objs.get(c.component.m_PathID); if (c.component.m_FileID === 0 && t && (t.o.classID === 4 || t.o.classID === 224)) goOfTransform.set(t.o.pathID, id);
  }
  const transformOf = new Map([...goOfTransform].map(([t, g]) => [g, t]));
  const goKey = new Map();
  const keyOfGo = id => {
    if (goKey.has(id)) return goKey.get(id);
    const go = objs.get(id); const t = objs.get(transformOf.get(id));
    let parent = '', siblings = [];
    if (t && t.v.m_Father.m_FileID === 0 && t.v.m_Father.m_PathID !== 0n) {
      const pt = objs.get(t.v.m_Father.m_PathID); const pgo = goOfTransform.get(t.v.m_Father.m_PathID);
      parent = pgo !== undefined ? keyOfGo(pgo) : '?';
      siblings = pt ? pt.v.m_Children.map(c => goOfTransform.get(c.m_PathID)) : [];
    } else siblings = [...objs.values()].filter(x => x.o.classID === 1 && !(objs.get(transformOf.get(x.o.pathID))?.v.m_Father.m_PathID)).map(x => x.o.pathID);
    const same = siblings.filter(s => objs.get(s)?.v.m_Name === go.v.m_Name);
    const k = `${parent}/${go.v.m_Name}#${Math.max(0, same.indexOf(id))}`;
    goKey.set(id, k); return k;
  };
  for (const [id, x] of objs) if (x.o.classID === 1) {
    keys.set(id, 'GO ' + keyOfGo(id));
    const seen = {};
    for (const c of x.v.m_Component) {
      if (c.component.m_FileID !== 0) continue; const cx = objs.get(c.component.m_PathID); if (!cx) continue;
      seen[cx.cls] = (seen[cx.cls] || 0) + 1; keys.set(cx.o.pathID, `${cx.cls} @ ${keyOfGo(id)} #${seen[cx.cls] - 1}`);
    }
  }
  const named = {};
  for (const [id, x] of [...objs].sort((a, b) => (a[0] < b[0] ? -1 : 1))) if (!keys.has(id)) {
    const k = `${x.cls}:${typeof x.v.m_Name === 'string' ? x.v.m_Name : ''}`; named[k] = (named[k] || 0) + 1; keys.set(id, `${k}#${named[k] - 1}`);
  }
  return { objs, keys };
}
module.exports = { objectKeys };
