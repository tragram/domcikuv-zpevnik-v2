import {
  ErrorComponent,
  Link,
  rootRouteId,
  useMatch,
  useRouter,
} from '@tanstack/react-router'
import type { ErrorComponentProps } from '@tanstack/react-router'
import { Trans } from '@lingui/react/macro'
import { Button } from '~/components/ui/button'

export function DefaultCatchBoundary({ error }: ErrorComponentProps) {
  const router = useRouter()
  const isRoot = useMatch({
    strict: false,
    select: (state) => state.id === rootRouteId,
  })

  console.error('DefaultCatchBoundary Error:', error)

  return (
    <div className="min-w-0 flex-1 p-4 flex flex-col items-center justify-center gap-6">
      <ErrorComponent error={error} />
      <div className="flex gap-2 items-center flex-wrap">
        <Button
          onClick={() => {
            router.invalidate()
          }}
        >
          <Trans>Try Again</Trans>
        </Button>
        {isRoot ? (
          <Button variant="outline" asChild>
            <Link to="/">
              <Trans>Home</Trans>
            </Link>
          </Button>
        ) : (
          <Button variant="outline" onClick={() => window.history.back()}>
            <Trans>Go Back</Trans>
          </Button>
        )}
      </div>
    </div>
  )
}
