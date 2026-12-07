// Phase 0 entry point. For now this only pulls in the stylesheet (Tailwind +
// FontAwesome + app styles) so the CDN dependencies can be dropped. The page
// logic still lives in the inline <script> in index.html and is split out into
// per-page modules in Phase 1.
import './styles/app.css';
import './app.js';
