import { useEffect, useState } from 'react'
import { api, clearToken, getToken, setToken } from './api/client'
import type { Project, User } from './lib/types'
import AuthPage from './pages/AuthPage'
import ProjectsPage from './pages/ProjectsPage'
import WorkspacePage from './pages/WorkspacePage'

export default function App() {
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState(true)
  const [project, setProject] = useState<Project | null>(null)

  useEffect(() => {
    const t = getToken()
    if (!t) { setLoading(false); return }
    api.me().then(setUser).catch(() => clearToken()).finally(() => setLoading(false))
  }, [])

  if (loading) return <div className="main"><p className="muted">Loading…</p></div>
  if (!user) return <AuthPage onAuth={async (tok) => { setToken(tok); setUser(await api.me()) }} />
  if (project) return <WorkspacePage project={project} user={user} onBack={() => setProject(null)} onLogout={() => { clearToken(); setUser(null); setProject(null) }} />
  return <ProjectsPage user={user} onOpen={setProject} onLogout={() => { clearToken(); setUser(null) }} />
}
