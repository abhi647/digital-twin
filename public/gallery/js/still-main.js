// Renders one shipped scene at a model time for posters and review stills:
//   still.html?scene=beverage&scenario=baseline&cam=overview&t=750&overlays=state,flow
// (A separate file rather than an inline script, so the gallery CSP can stay script-src 'self'.)
import { renderStill } from './still.js'
renderStill(document.getElementById('stage'), new URLSearchParams(location.search)).then((info) => { window.__still = info; window.__ready = true }).catch((e) => { window.__error = e.message; console.error(e) })
