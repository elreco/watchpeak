import { renderToString } from 'react-dom/server'
import { App } from './App.tsx'
import type { PageData } from '../shared/pages.ts'
export const render = (page: PageData) => renderToString(<App page={page} />)
