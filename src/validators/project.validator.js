const Joi = require('joi');
const { PROJECT_STATUS_VALUES } = require('../models/project.model');
const { id, idParams, pagination } = require('./common');

const name = Joi.string().trim().min(1).max(100);
const description = Joi.string().trim().max(1000).allow('');
const status = Joi.string().valid(...PROJECT_STATUS_VALUES);

const list = {
  query: Joi.object({
    ownerId: id,
    status,
    ...pagination,
  }),
};

const getOne = {
  params: idParams,
};

const create = {
  body: Joi.object({
    name: name.required(),
    description,
    status,
  }),
};

const update = {
  params: idParams,
  body: Joi.object({
    name,
    description,
    status,
  }).min(1),
};

module.exports = { list, getOne, create, update, remove: getOne };
