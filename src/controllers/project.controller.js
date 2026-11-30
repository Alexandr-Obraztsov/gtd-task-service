const projectService = require('../services/project.service');

async function list(req, res) {
  res.status(200).json(await projectService.listProjects(req.actor, req.validated.query));
}

async function getOne(req, res) {
  res.status(200).json(await projectService.getProject(req.actor, req.validated.params.id));
}

async function create(req, res) {
  res.status(201).json(await projectService.createProject(req.actor, req.validated.body));
}

async function update(req, res) {
  const { params, body } = req.validated;
  res.status(200).json(await projectService.updateProject(req.actor, params.id, body));
}

async function remove(req, res) {
  await projectService.deleteProject(req.actor, req.validated.params.id);
  res.status(204).send();
}

module.exports = { list, getOne, create, update, remove };
