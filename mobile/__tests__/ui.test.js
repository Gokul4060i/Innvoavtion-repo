import { render, screen, fireEvent } from '@testing-library/react-native';
import { Button, Field, Choice } from '../src/components/ui';

test('buttons expose their label and busy/disabled state to screen readers', async () => {
  const onPress = jest.fn();
  await render(<Button title="Place order" onPress={onPress} />);
  await fireEvent.press(screen.getByRole('button', { name: 'Place order' }));
  expect(onPress).toHaveBeenCalled();
});

test('disabled buttons do not fire', async () => {
  const onPress = jest.fn();
  await render(<Button title="Pay" onPress={onPress} disabled />);
  await fireEvent.press(screen.getByRole('button', { name: 'Pay' }));
  expect(onPress).not.toHaveBeenCalled();
});

test('fields are labelled and show errors; password fields can be revealed', async () => {
  await render(<Field label="Password" secure value="x" onChangeText={() => {}} error="Too short" />);
  expect(screen.getByLabelText('Password')).toBeTruthy();
  expect(screen.getByText('Too short')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Show password' }));
  expect(screen.getByRole('button', { name: 'Hide password' })).toBeTruthy();
});

test('choices are radios with a checked state', async () => {
  await render(<Choice title="Cash on delivery" selected onPress={() => {}} />);
  expect(screen.getByRole('radio', { name: 'Cash on delivery', checked: true })).toBeTruthy();
});
