import { z } from 'zod';

export const emailField = z.string().trim().min(1, 'Enter your email address.').pipe(z.email('Enter a valid email address.'));
export const passwordField = z.string().min(10, 'Use at least 10 characters.').max(128, 'Use 128 characters or fewer.')
  .regex(/[A-Za-z]/, 'Include at least one letter.').regex(/\d/, 'Include at least one number.');

const matching = [(v) => v.password === v.confirm, { path: ['confirm'], message: 'The passwords do not match.' }];
export const loginSchema = z.object({ email: emailField, password: z.string().min(1, 'Enter your password.'), remember: z.boolean() });
export const forgotSchema = z.object({ email: emailField });
export const newPasswordSchema = z.object({ password: passwordField, confirm: z.string() }).refine(...matching);
export const changePasswordSchema = z.object({ currentPassword: z.string().min(1, 'Enter your current password.'), password: passwordField, confirm: z.string() }).refine(...matching);
export const profileSchema = z.object({ name: z.string().trim().min(2, 'Enter your name.').max(80, 'Use 80 characters or fewer.') });
export const inviteSchema = z.object({
  name: z.string().trim().min(2, 'Enter the person’s name.').max(80, 'Use 80 characters or fewer.'),
  email: emailField,
  roleIds: z.array(z.string()).min(1, 'Choose at least one role.'),
});
