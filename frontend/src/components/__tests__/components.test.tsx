import { render, screen } from '@testing-library/react'
import { ClassificationBadge, FileIcon, Table, VerifiedBadge } from '..'

const evil = '<img src=x onerror=alert(1)>'

describe('components', () => {
  it('NFR-USE-01: ClassificationBadge renders label', () => {
    render(<ClassificationBadge level="confidential" />)
    expect(screen.getByText('Confidential')).toBeInTheDocument()
  })

  it('NFR-USE-01: VerifiedBadge renders state', () => {
    render(<VerifiedBadge state="verified" />)
    expect(screen.getByText(/Verified sender/)).toBeInTheDocument()
  })

  it('INV-14: Table renders untrusted name as text', () => {
    const { container } = render(
      <Table
        columns={[
          { key: 'icon', header: 'Icon', render: (r: { name: string }) => <FileIcon name={r.name} /> },
          { key: 'name', header: 'Name', render: (r: { name: string }) => r.name },
        ]}
        rows={[{ name: evil }]}
        rowKey={(r) => r.name}
      />,
    )
    expect(screen.getByText(evil)).toBeInTheDocument()
    expect(container.querySelector('img')).toBeNull()
  })
})
