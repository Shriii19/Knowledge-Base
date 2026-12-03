import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import Workspace from './layouts/Workspace';
import { Overview } from './pages/Overview';
import { Categories } from './pages/Categories';
import { Articles, ArticleEditor, ArticleViewer } from './pages/Articles';
import Foundation from './pages/Foundation';
import {
  CommandLibrary, DiagnosticHistory, Reports, Settings, TroubleshootingSessions
} from './pages/OperatorPages';

export default function App() {
  return <BrowserRouter><Routes><Route element={<Workspace />}>
    <Route index element={<Overview />} />
    <Route path="/articles" element={<Articles />} />
    <Route path="/articles/new" element={<ArticleEditor />} />
    <Route path="/articles/:id" element={<ArticleViewer />} />
    <Route path="/articles/:id/edit" element={<ArticleEditor />} />
    <Route path="/categories" element={<Categories />} />
    <Route path="/commands" element={<CommandLibrary />} />
    <Route path="/sessions" element={<TroubleshootingSessions />} />
    <Route path="/diagnostics" element={<DiagnosticHistory />} />
    <Route path="/reports" element={<Reports />} />
    <Route path="/settings" element={<Settings />} />
    <Route path="/system-status" element={<Foundation />} />
    <Route path="*" element={<Navigate to="/" replace />} />
  </Route></Routes></BrowserRouter>;
}
