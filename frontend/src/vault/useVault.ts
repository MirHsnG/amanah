import { useContext } from 'react'
import { VaultContext, type VaultApi } from './VaultContext'

export function useVault(): VaultApi {
  const ctx = useContext(VaultContext)
  if (!ctx) throw new Error('useVault must be used inside VaultProvider')
  return ctx
}
