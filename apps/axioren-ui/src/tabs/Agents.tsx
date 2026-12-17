/** Agents tab (spec §3.6) — real BYOA CLI worker status (probe via the Apps
 *  contract), Leader/Swarm roles, and the swarm message board
 *  (`axio.swarm.message`). M3: `GET /adapters` + `GET /swarm/messages`. */
import * as React from 'react'

export function AgentsTab(): React.JSX.Element {
  return (
    <div className="card">
      <h3>Agents</h3>
      <p className="muted">
        Đang triển khai (milestone M3): trạng thái worker CLI thật (claude-code, codex, opencode,
        gemini-cli) từ <span className="mono">GET /adapters</span>, vai trò Leader/Swarm (P7), và board
        tin nhắn swarm từ <span className="mono">GET /swarm/messages</span>. Không hiển thị worker ảo.
      </p>
    </div>
  )
}
