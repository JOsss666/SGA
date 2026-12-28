import SystemAIError from '../core/errors/SystemAIError.js';
import globalSearchSkill from './definitions/globalSearch.skill.js';
import sgaQueriesSkill from './definitions/sgaQueries.skill.js';

import treasuryActionsSkill from './definitions/treasuryActions.skill.js';
import salesActionsSkill from './definitions/salesActions.skill.js';

const skills = new Map([globalSearchSkill, sgaQueriesSkill, treasuryActionsSkill, salesActionsSkill].map(skill => [skill.id, skill]));

export const resolveAgentSkills = (ids = []) => ids.map(id => {
    const skill = skills.get(id);
    if (!skill) throw new SystemAIError(`La skill ${id} no está registrada.`, { code: 'SKILL_NOT_FOUND' });
    return skill;
});
