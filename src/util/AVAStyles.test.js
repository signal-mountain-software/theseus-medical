import { AVADefaults, AVATextStyle } from './AVAStyles';

afterEach(() => {
  AVADefaults({ fontSize: undefined });
});

it('uses a 1rem base for login prompts until a saved font preference is loaded', () => {
  expect(AVATextStyle({ size: 1.4 }).fontSize).toBe('1.4rem');

  AVADefaults({ fontSize: 2 });
  expect(AVATextStyle({ size: 1.4 }).fontSize).toBe('2.8rem');
});
