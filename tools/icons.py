import asyncio
from playwright.async_api import async_playwright
def svg(pad):
    # pad: fraction of empty margin around the map (maskable icons need a safe zone)
    s = 100*(1-2*pad); o = 100*pad
    return f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="100%" height="100%">
<defs><radialGradient id="a" cx="0" cy="1" r="1"><stop offset="0" stop-color="#57c99f" stop-opacity=".35"/><stop offset="1" stop-color="#57c99f" stop-opacity="0"/></radialGradient>
<radialGradient id="b" cx="1" cy="0" r="1"><stop offset="0" stop-color="#e5654e" stop-opacity=".3"/><stop offset="1" stop-color="#e5654e" stop-opacity="0"/></radialGradient></defs>
<rect width="100" height="100" fill="#0f1b23"/><rect width="100" height="100" fill="url(#a)"/><rect width="100" height="100" fill="url(#b)"/>
<g transform="translate({o} {o}) scale({s/108}) translate(4 4)">
<rect x="1" y="1" width="98" height="98" rx="16" fill="#163040" stroke="#2e4d5e" stroke-width="1"/>
<path d="M8,19 C28,32 38,44 50,50 S72,68 92,81" stroke="#234d66" stroke-width="9" fill="none" stroke-linecap="round"/>
<g fill="none" stroke-width="8" stroke-linecap="round" stroke-linejoin="round" stroke="#0d1a22"><path d="M14,86 L14,24 Q14,14 24,14 L86,14"/><path d="M17,83 L83,17"/><path d="M14,86 L76,86 Q86,86 86,76 L86,14"/></g>
<g fill="none" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"><path d="M14,86 L14,24 Q14,14 24,14 L86,14" stroke="#8fcdb2"/><path d="M17,83 L83,17" stroke="#dcaa4a"/><path d="M14,86 L76,86 Q86,86 86,76 L86,14" stroke="#ee5a40"/></g>
<g transform="translate(14 86) rotate(45)"><rect x="-7" y="-7" width="14" height="14" rx="2.6" fill="#2e9c74" stroke="#0c161d" stroke-width="1.4"/></g>
<g transform="translate(86 14) rotate(45)"><rect x="-7" y="-7" width="14" height="14" rx="2.6" fill="#b9402c" stroke="#0c161d" stroke-width="1.4"/></g>
</g></svg>'''
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        for name, size, pad in [('icon-192.png',192,.08),('icon-512.png',512,.08),('icon-maskable-512.png',512,.16),('apple-touch-icon.png',180,.1)]:
            pg = await b.new_page(viewport={'width':size,'height':size})
            await pg.set_content(f'<html><body style="margin:0">{svg(pad)}</body></html>')
            await pg.screenshot(path=f'/home/claude/site/{name}', clip={'x':0,'y':0,'width':size,'height':size})
            await pg.close()
        await b.close()
asyncio.run(main())
