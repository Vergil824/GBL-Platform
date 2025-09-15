# SOFT3888_TU14_03_P27 Project

## Prequisites

Before you start, ensure you have the following installed
- **Node.js** (version 18 or higher) - [Download here](https://nodejs.org/)
- **npm** (comes with Node.js)
- **Git** - [Download here](https://git-scm.com/)

## Quick Start

1. **Clone the repository**:
    ```bash
    git clone <repository_url>
    cd SOFT38888_TU14_03_P27
    ```

2. **Install frontend dependencies**:
    ```
    cd frontend
    npm install
    ```

3. **Start the development server**:
    ```bash
    npm run dev
    ```

4. **Open your browser** to `http://localhost:5173/`


## Frontend Setup

### Technology Stack
- **React 19** with TypeScript
- **Vite** for build tooling and development
- **Tailwind CSS v4** - Styling framework
- **shadcn/ui** for component library (newly added)
- **React Router Dom** for navigation
- **Socket.io** for real-time communication

## Installation and Setup

1. **Clone the repository and navigate to frontend directory**
   ```bash
   cd frontend
   ```

2. **Install/Update Dependencies**
   ```bash
   npm install
   ```

3. **Verify shadcn/ui configuration**
   The project uses shadcn/ui components with custom styling. The config includes:
   - Import alias: `@/` maps to `./src/`
   - Components location: `src/components/ui`
   - Utils location: `src/lib/utils.ts`

## Development

1. **Start the development server**
   ```bash
   npm run dev
   ```
   This will start the Vite dev server on `http://localhost:5173`

2. **Backend Integration**
   The frontend is configured to proxy API calls to the backend:
   - API calls: `http://localhost:45231`
   - Socket.io: `http://localhost:45231`

   Make sure your backend is running on port 45231 for full functionality

## shadcn/ui Components

This project uses shadcn/ui for consistent, accessible UI components. Currently these are the components installed
- `command` - For combobox funtionality
- `popover` - For dropdown menus
- `button` - For interactive buttons if need be

### Adding New shadcn/ui Components

To add additional shadcn/ui components:

```bash
npx shadcn@latest add [component-name]
```

### Available Scripts
```bash
npm run dev      # Start development server
npm run build    # Build for production
npm run lint     # Run ESLint
npm run preview  # Preview production build
```



### Styling with Tailwind CSS v4
This project uses Tailwind CSS v4 with the Vite plugin:
- Tailwind is imported in `src/index.css` with `@import "tailwindcss"`
- Configuration is in `tailwind.config.js`
- Uses the `@tailwindcss/vite` plugin for optimal performance (specifically for Vite apps)

## Backend Setup

### Prerequisites
- Python 3.11 or higher
- pip

### Installation
1. **Navigate to backend directory**:
   ```bash
   cd backend
   ```

2. **Create and activate virtual environment**:
   ```bash
   # Windows
   python -m venv .venv
   .venv\Scripts\activate
   
   # Mac/Linux
   python3 -m venv .venv
   source .venv/bin/activate
   ```

3. **Install dependencies**:
   ```bash
   pip install --upgrade pip
   pip install -r requirements.txt
   ```

4. **Initialize database**:
   ```bash
   python -c "
   import sqlite3
   db = sqlite3.connect('gbl.sqlite3')
   db.execute('PRAGMA journal_mode=WAL;')
   db.execute('PRAGMA synchronous=NORMAL;')
   db.close()
   print('SQLite ready (WAL mode).')
   "
   ```

5. **Run the backend**:
   ```bash
   python run.py
   ```

The backend will be available at `http://localhost:5000`

### API Endpoints
- `GET /healthz` - Health check
- `GET /readyz` - Readiness check
- `GET /sessions` - List sessions (might change)
- `POST /sessions` - Create session (might change)

### Socket.IO Events (This might change in the future)
- Room: `session:{id}`
- Events: `state`, `attempt:new`, `grade:update`, `leaderboard:delta`

## Development Workflow

### Creating a new feature branch
```bash
git checkout -b your-feature-name
```

### Making commits
```bash
git add .
git commit -m "Add your descriptive commit message"
git push -u origin your-feature-name
```

## Troubleshooting

### Common Issues

**Node.js version issues:**
- Ensure you're using Node.js 18 or higher
- Check with: `node --version`

**Dependencies not installing:**
- Clear npm cache: `npm cache clean --force`
- Delete node_modules and reinstall: `rm -rf node_modules package-lock.json && npm install`

**Tailwind styles not working:**
- Ensure you're using Node.js 18+
- Restart the dev server: `npm run dev`
- Check browser console for errors

**Port already in use:**
- The dev server runs on port 5173 by default
- If blocked, Vite will automatically try the next available port

## Browser Support

This project targets modern browsers:
- Safari 16.4+
- Chrome 111+
- Firefox 128+

## Contributing

1. Create a feature branch from `main`
2. Make your changes
3. Test thoroughly
4. Commit with descriptive messages
5. Push and create a pull request