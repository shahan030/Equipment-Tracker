export interface User {
  _id: string;
  name: string;
  email: string;
  createdAt: string;
}

export interface AuthSession {
  token: string;
  user: User;
}

export interface LoginInput {
  email: string;
  password: string;
}

export interface RegisterInput extends LoginInput {
  name: string;
}

export const USER_RULES = {
  nameMaxLength: 60,
  passwordMinLength: 8,
  passwordMaxLength: 72,
} as const;
