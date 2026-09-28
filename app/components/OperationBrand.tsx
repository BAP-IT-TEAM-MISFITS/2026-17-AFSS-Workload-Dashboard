'use client'

import { createContext, useContext, useState, type ReactNode } from 'react'

type OperationId = 1 | 10 | 8

const OperationBrandContext = createContext<{
  operation: OperationId
  setOperation: (operation: OperationId) => void
} | null>(null)

export function OperationBrandProvider({ children }: { children: ReactNode }) {
  const [operation, setOperation] = useState<OperationId>(1)

  return (
    <OperationBrandContext.Provider value={{ operation, setOperation }}>
      {children}
    </OperationBrandContext.Provider>
  )
}

export function useOperationBrand() {
  const context = useContext(OperationBrandContext)
  if (!context) throw new Error('useOperationBrand must be used within OperationBrandProvider')
  return context
}
