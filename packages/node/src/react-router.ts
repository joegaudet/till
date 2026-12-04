// @till-ts/node/react-router: the public config in a React Router (framework mode) app.
//
// In app/root.tsx, the loader gives the JSON, and the document puts it in the tag:
//
//   export const loader = () => ({ tillPublic: tillPublicJson(env) })
//   <script type="application/json" id="till-public" dangerouslySetInnerHTML={{ __html: data.tillPublic }} />
//
// Or, in a custom server, fill the tag of each HTML response with `injectPublicResponse`.
export { injectPublicResponse, publicValues, tillPublicJson } from './index.js'
