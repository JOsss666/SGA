import SystemAIError from '../core/errors/SystemAIError.js';
import globalSearchSkill from './definitions/globalSearch.skill.js';

const skills = new Map([[globalSearchSkill.id, globalSearchSkill]]);

export const resolveAgentSkills = (ids = []) => ids.map(id => {
    const skill = skills.get(id);
    if (!skill) throw new SystemAIError(`La skill ${id} no está registrada.`, { code: 'SKILL_NOT_FOUND' });
    return skill;
});
