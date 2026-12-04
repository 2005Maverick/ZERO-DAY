'use client'

import { ReactNode } from 'react'
import { NavigationProvider } from '@/lib/contexts/navigation-context'
import { UserProvider } from '@/lib/contexts/user-context'
import { PreferenceEffects } from '@/components/app/preference-effects'

export function Providers({ children }: { children: ReactNode }) {
    return (
        <UserProvider>
            <NavigationProvider>
                <PreferenceEffects />
                {children}
            </NavigationProvider>
        </UserProvider>
    )
}
