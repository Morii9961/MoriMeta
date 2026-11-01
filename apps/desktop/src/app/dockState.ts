// SPDX-License-Identifier: GPL-3.0-or-later
// Pure UI state of the panel columns (direction 06): the Session's "needs attention" counts, read
// once per scan, so the Session tab can carry its count while another tab is in front. Nothing
// here touches the plan, the gate or any command.

import { create } from 'zustand'
import type { Attention } from '../ipc/types'

interface DockState {
  /** Session › Needs attention (null while unknown). */
  attention: Attention | null
  setAttention: (a: Attention | null) => void
}

export const useDock = create<DockState>((set) => ({
  attention: null,
  setAttention: (attention) => set({ attention }),
}))
