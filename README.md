# SafeCircle Web App

A browser-based version of **SafeCircle – Smart Emergency Contact & Personal
Safety System**, built with plain HTML, CSS and JavaScript. No Python, backend,
external libraries, or account service is required.

## Features

- Responsive dashboard and navigation
- Profile and trusted-contact add/edit/delete forms
- User-confirmed SOS countdown with cancellation
- Optional foreground-only shake detection and safe demonstration mode
- Permission-based, one-time browser geolocation and map handoff
- Local check-ins, locality records, active events and date-filtered history
- Emergency guide and user-confirmed dialler links
- Selected-contact emergency-message preparation through the device's share or
  messaging app

## Run locally

The site can be opened by double-clicking `index.html`, but browser geolocation
and motion permissions normally require `localhost` or HTTPS. A simple local
server is recommended. With Node.js installed, from this folder run:

```powershell
node -e "require('http').createServer((req,res)=>{const fs=require('fs');const path=require('path');const root=process.cwd();const file=path.join(root,decodeURIComponent(req.url.split('?')[0]));fs.readFile(file,(err,data)=>{if(err){res.writeHead(404);res.end('Not found');return;}const ext=path.extname(file);res.setHeader('Content-Type',ext==='.html'?'text/html; charset=utf-8':ext==='.css'?'text/css; charset=utf-8':ext==='.js'?'text/javascript; charset=utf-8':'application/octet-stream');res.end(data);});}).listen(8000,()=>console.log('SafeCircle: http://localhost:8000'))"
```

Then open <http://localhost:8000>.

## Personal data and safety

- Profile details, contacts, and safety records use browser `localStorage`.
  They stay in this browser profile and are not sent to a server by this app.
- This is device-local storage, not encrypted storage. Anyone with access to
  this browser profile may be able to read it. Do not use real sensitive
  emergency information in a public or shared computer browser.
- Clearing browser site data can erase saved records. Data does not sync across
  browsers or devices. A multi-user hosted service would need authentication,
  private server-side storage, access controls, encryption, and a privacy review.
- Location is requested only after the user taps the location button. No
  continuous or background tracking is performed.
- The SOS flow records a local event and offers explicit user choices. It
  never places a call or sends a message automatically. Browser handoff cannot
  prove message delivery.
- Shake detection is optional, foreground-only, browser/device dependent, and
  may not be supported on desktop.
- Emergency numbers 112, 108, 101 and 100 are India defaults; confirm local
  numbers for your region.

## Publish as a public static website

This folder is ready for a static host, but it has **not** been uploaded or
published. For example:

1. Create or choose a GitHub repository and review it for private information.
2. Add only the `web-app` folder contents, not the Android build output,
   local databases, or personal browser data.
3. In the repository's **Settings → Pages**, choose **Deploy from a branch**,
   select the branch and `/web-app` folder, then save.
4. Wait for GitHub Pages to provide the public URL. Use HTTPS for browser
   location permission.

Anyone can load the public static site, but each visitor's saved data remains
separate in their own browser. Public hosting does not create user accounts,
remote backups, or data sharing.
