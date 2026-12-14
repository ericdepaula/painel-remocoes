import { render, screen } from '@testing-library/react'
import App from '../src/App.jsx'
test('renderiza título', () => { render(<App/>); expect(screen.getByText(/Controle de remoções/)).toBeTruthy() })
