import { useTenantQuery } from '../../hooks/useTenantQuery';
import { enterpriseGroupsService } from '../../services/enterprise-groups.service';

export interface Rubro {
  name: string;
  groups: string[];
  branches: number;
}

// «Tecnologia» y «Tecnología» son el mismo rubro: se comparan sin tildes ni mayúsculas.
const rubroKey = (name: string) => name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim().toLowerCase();

export function useRubros() {
  return useTenantQuery(['platform-rubros'], async (signal) => {
    const rubros = new Map<string, Rubro>();
    let page = 1;
    let totalPages: number;
    do {
      const data = await enterpriseGroupsService.getPlatformGroups({ page, pageSize: 50, includeMetrics: false }, signal);
      totalPages = data.pagination.totalPages;
      for (const group of data.groups) {
        for (const unit of group.businessUnits || []) {
          const key = rubroKey(unit.name);
          const rubro = rubros.get(key) || { name: unit.name.trim(), groups: [], branches: 0 };
          if (!rubro.groups.includes(group.name)) rubro.groups.push(group.name);
          rubro.branches += (group.branches || []).filter((branch: { businessUnitId?: string | null }) => branch.businessUnitId === unit.id).length;
          rubros.set(key, rubro);
        }
      }
      page += 1;
    } while (page <= totalPages);
    return [...rubros.values()].sort((left, right) => left.name.localeCompare(right.name, 'es'));
  }, { staleTime: 5 * 60_000 });
}
