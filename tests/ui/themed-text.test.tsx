import { render } from '@testing-library/react-native';
import { Text } from 'react-native';

describe('UI render smoke', () => {
  it('renders synthetic owner-shell text', () => {
    const screen = render(<Text accessibilityRole="header">Soena Management</Text>);
    expect(screen.getByRole('header').props.children).toBe('Soena Management');
  });
});
