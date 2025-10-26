import React from 'react';
import { render, screen } from '@testing-library/react';
import { CommandDialog, CommandShortcut } from '@/components/ui/command'; 

jest.mock('lucide-react', () => ({
  Search: () => <svg data-testid="search-icon" />,
}));

describe('CommandDialog', () => {
  it('open is false so it should not render the dialog or its children', () => {
    const childText = 'Hello from inside the dialog test';

    render(
      <CommandDialog open={false}>
        <div>{childText}</div>
      </CommandDialog>
    );

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    expect(screen.queryByText(childText)).not.toBeInTheDocument();
  });
});

describe('Command shortcut', () => {
  it('check that commandshortcut renders', () => {
    const shortcutText = 'Ctrl+K';
    render(<CommandShortcut>{shortcutText}</CommandShortcut>);
    expect(screen.getByText(shortcutText)).toBeInTheDocument();
  });
});