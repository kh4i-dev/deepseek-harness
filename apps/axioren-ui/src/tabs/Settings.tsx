/** Settings tab — Models (NVIDIA NIM catalog from `GET /models`, spec §1:
 *  no DeepSeek account concept) + theme. The Direct composer reads the
 *  selected model from here. */
import * as React from 'react'
import { bridge, usePoll, type ModelsResponse } from '../api'

export function SettingsTab(): React.JSX.Element {
  const models = usePoll<ModelsResponse>(() => bridge.models(), 60_000)
  const [selected, setSelected] = React.useState<string>('')

  React.useEffect(() => {
    if (selected === '' && models.data?.defaultModel) setSelected(models.data.defaultModel)
  }, [models.data, selected])

  const groups = models.data?.groups ?? []
  const flat = groups.flatMap((g) => {
    const list = Array.isArray(g.models) ? (g.models as Array<Record<string, unknown>>) : []
    return list.map(m => ({ groupId: g.id, groupName: g.name, id: String(m.id ?? m.name ?? ''), name: String(m.name ?? m.id ?? '') }))
  })

  return (
    <div>
      <div className="card">
        <h3>Models — NVIDIA NIM</h3>
        {models.error !== null && <div className="error-box" role="alert">{models.error}</div>}
        {models.data !== null && models.data.nimConfigured === false && (
          <p className="muted">NIM key chưa cấu hình (AXIO_CORE_API_KEY / NENE_KEY_NVIDIA) — chat sẽ báo lỗi provider inline.</p>
        )}
        {flat.length === 0 && models.error === null && <p className="muted">Đang tải catalog…</p>}
        <table className="data">
          <thead><tr><th>Provider</th><th>Model</th><th></th></tr></thead>
          <tbody>
            {flat.map(m => (
              <tr key={`${m.groupId}:${m.id}`}>
                <td className="muted">{m.groupName}</td>
                <td className="mono">{m.id}</td>
                <td>
                  <button onClick={() => setSelected(m.id)} aria-pressed={selected === m.id}>
                    {selected === m.id ? 'Đang chọn' : 'Chọn'}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {selected !== '' && (
          <p className="muted" style={{ marginTop: 8 }}>
            Model mặc định cho Direct: <span className="mono">{selected}</span>
          </p>
        )}
      </div>
      <div className="card">
        <h3>Ghi chú</h3>
        <p className="muted">
          Luồng đăng nhập không có khái niệm tài khoản DeepSeek (spec §1). Provider cấu hình qua env của
          launcher (<span className="mono">NENE_KEY_NVIDIA</span> / <span className="mono">NVIDIA_API_KEY</span>,
          fallback <span className="mono">AXIO_CORE_API_KEY</span> cho dispatcher/reviewer).
        </p>
      </div>
    </div>
  )
}
