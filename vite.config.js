import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { viteSingleFile } from 'vite-plugin-singlefile'

// The hosted demo preview's own title and search text. Only `npm run build:preview` adds them.
const PREVIEW_HEAD = '<meta name="claude:search" content="A clickable demo of metaAcademy, an online training app with a learner side and an admin side. Learners sign in, scroll a day-by-day course, open topics, mark them complete and track progress toward a certificate. Admins see a dashboard, manage 100-seat batches, invite learners by email, set a 22-day, 2-month or 3-month schedule and follow each learner\'s milestone. Staff sign in as super admin, admin or read-only mentor; super admins manage roles and sign-ins, import interns and read an audit log. Has a public sign-up. Looks like a modern learning platform or LMS." />'

const previewHead = () => ({
  name: 'preview-head',
  transformIndexHtml: html => html.replace('<title>metaAcademy</title>', '<title>metaAcademy demo</title>\n' + PREVIEW_HEAD),
})

// `npm run build` is the production app (dist/). `npm run build:preview` makes one self-contained index.html for the demo preview.
export default defineConfig(({ mode }) => ({
  plugins: mode === 'single' ? [react(), viteSingleFile(), previewHead()] : [react()],
  build: { outDir: mode === 'single' ? 'dist-preview' : 'dist' },
}))
