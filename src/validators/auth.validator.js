const Joi = require('joi');
const { email, password } = require('./common');

const register = {
  body: Joi.object({
    email: email.required(),
    password: password.required(),
  }),
};

const login = {
  body: Joi.object({
    email: email.required(),
    password: Joi.string().max(72).required(),
  }),
};

const noInput = {};

const preferences = {
  body: Joi.object({
    emailNotifications: Joi.boolean().required(),
  }),
};

module.exports = { register, login, refresh: noInput, logout: noInput, me: noInput, preferences };
