import { StrictMode } from 'react';

const mockAppComponent = jest.fn(() => <div data-testid="app-root" />);

jest.mock('@/App', () => ({
  __esModule: true,
  default: mockAppComponent,
}));

const mockRender = jest.fn();

jest.mock('react-dom/client', () => ({
  createRoot: jest.fn(() => ({
    render: mockRender,
  })),
}));

describe('main entrypoint', () => {
  beforeEach(() => {
    mockAppComponent.mockReset();
    mockRender.mockReset();
    document.body.innerHTML = '<div id="root"></div>';
    jest.resetModules();
  });

  it('creates a root and renders App inside StrictMode', async () => {
    const { createRoot } = await import('react-dom/client');

    await import('@/main');
    const { default: LatestApp } = await import('@/App');

    expect(createRoot).toHaveBeenCalledWith(document.getElementById('root'));
    expect(mockRender).toHaveBeenCalledTimes(1);

    const renderedTree = mockRender.mock.calls[0][0];
    expect(renderedTree.type).toBe(StrictMode);
    const strictChildren = renderedTree.props.children;
    const childrenArray = Array.isArray(strictChildren) ? strictChildren : [strictChildren];
    const appElement = childrenArray.find((child: any) => child?.type === LatestApp);
    expect(appElement).toBeDefined();
  });
});
