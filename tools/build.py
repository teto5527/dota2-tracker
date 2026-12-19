#!/usr/bin/env python3
"""把 src/template.html 组装成可直接打开的 index.html。

用法：python3 tools/build.py
- 嵌入英雄、物品常量（src/consts.json）
- 嵌入录像解析器（vendor/deadem-dota2.min.js，MIT）
- 写入版本号（VERSION）
- 生成离线缓存脚本 sw.js（src/sw.js）
"""
import json, pathlib, re

R = pathlib.Path(__file__).resolve().parent.parent
version = (R / 'VERSION').read_text(encoding='utf8').strip()
s = (R / 'src/template.html').read_text(encoding='utf8')
# Source order is explicit in the template. Preserve the existing script scope.
def include(match):
    return (R / 'src' / match[1]).read_text(encoding='utf8')

s = re.sub(r'^/\*@include ([a-zA-Z0-9_/]+\.(?:js|css))\*/\n', include, s, flags=re.M)
assert '/*@include ' not in s, 'Invalid include directive'
c = json.loads((R / 'src/consts.json').read_text(encoding='utf8'))
dump = lambda o: json.dumps(o, ensure_ascii=False, separators=(',', ':'))
s = s.replace('/*@HEROES@*/{}', dump(c['h'])).replace('/*@ITEMS@*/{}', dump(c['i']))
s = s.replace('/*@EN@*/{}', dump(json.loads((R / 'src/ui/en.json').read_text(encoding='utf8'))))
d = (R / 'vendor/deadem-dota2.min.js').read_text(encoding='utf8')
assert '</script' not in d and '<!--' not in d, '解析器代码不能直接内嵌'
s = s.replace('<!--@DEADEM@-->', '<script type="text/plain" id="deadem-src">/* @deademx/dota2, MIT License, https://github.com/Igor-Losev/deadem */\n' + d + '</script>')
s = s.replace('__VERSION__', version)
for mark in ('/*@HEROES@*/', '/*@ITEMS@*/', '<!--@DEADEM@-->', '__VERSION__'):
    assert mark not in s, '占位符没有替换：' + mark
(R / 'index.html').write_text(s, encoding='utf8', newline='\n')
print(f'index.html  v{version}  {len(s.encode()) // 1024} KB')
sw = (R / 'src/sw.js').read_text(encoding='utf8').replace('__VERSION__', version)
assert '__VERSION__' not in sw
(R / 'sw.js').write_text(sw, encoding='utf8', newline='\n')
print(f'sw.js       v{version}')
