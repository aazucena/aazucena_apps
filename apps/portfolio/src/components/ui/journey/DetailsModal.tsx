/**
 * Skill Details Modal Component
 * Displays detailed information about a specific skill when clicked in the network graph
 * (ui Dialog: focus trap, Escape, labelled by the skill name).
 */

import type { SkillDetails } from "@aazucena/types";
import {
  Badge,
  Button,
  Dialog,
  DialogBody,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from "@aazucena/ui";

interface DetailsModalProps {
  isOpen: boolean;
  onClose: () => void;
  skillDetails: SkillDetails | null;
}

export function DetailsModal({
  isOpen,
  onClose,
  skillDetails,
}: DetailsModalProps) {
  return (
    <Dialog
      open={isOpen && !!skillDetails}
      onOpenChange={(open) => !open && onClose()}
    >
      <DialogContent size="lg" className="overflow-hidden p-0">
        {skillDetails && (
          <>
            <div className="flex items-center gap-4 border-b border-rule p-6">
              <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-control border border-rule bg-state font-mono text-2xl text-signal">
                {skillDetails.name.charAt(0).toUpperCase()}
              </div>
              <div className="min-w-0">
                <DialogTitle className="mb-1 text-2xl font-semibold text-foreground">
                  {skillDetails.name}
                </DialogTitle>
                <DialogDescription asChild>
                  <div>
                    <Badge variant="outline">{skillDetails.category}</Badge>
                  </div>
                </DialogDescription>
              </div>
            </div>

            <DialogBody className="max-h-[60vh] overflow-y-auto p-6">
              <dl className="mb-8 grid grid-cols-2 gap-4 sm:grid-cols-4">
                {[
                  ["Years used", String(skillDetails.yearsUsed.length)],
                  ["Projects", String(skillDetails.totalProjects)],
                  ["First used", String(skillDetails.firstUsed.getFullYear())],
                ].map(([label, value]) => (
                  <div
                    key={label}
                    className="rounded-card border border-rule bg-state p-4"
                  >
                    <dt className="mb-1 micro-label text-muted-foreground">
                      {label}
                    </dt>
                    <dd className="font-mono text-2xl text-foreground">
                      {value}
                    </dd>
                  </div>
                ))}
                <div className="rounded-card border border-rule bg-state p-4">
                  <dt className="mb-1 micro-label text-muted-foreground">
                    Proficiency
                  </dt>
                  <dd className="mt-1">
                    <Badge
                      variant={
                        skillDetails.proficiencyLevel === "Expert"
                          ? "cyber"
                          : skillDetails.proficiencyLevel === "Advanced"
                            ? "outline"
                            : "secondary"
                      }
                    >
                      {skillDetails.proficiencyLevel}
                    </Badge>
                  </dd>
                </div>
              </dl>

              <div className="space-y-6">
                <section>
                  <h3 className="mb-3 micro-label text-muted-foreground">
                    Experience timeline
                  </h3>
                  <ul className="flex flex-wrap gap-2">
                    {skillDetails.yearsUsed.map((year) => (
                      <li
                        key={year}
                        className="rounded-control border border-rule bg-state px-3 py-1 font-mono text-sm text-signal"
                      >
                        {year}
                      </li>
                    ))}
                  </ul>
                </section>

                <section>
                  <h3 className="mb-3 micro-label text-muted-foreground">
                    Related skills
                  </h3>
                  <ul className="flex flex-wrap gap-2">
                    {skillDetails.relatedSkills.map((skill) => (
                      <li key={skill}>
                        <Badge variant="secondary">{skill}</Badge>
                      </li>
                    ))}
                  </ul>
                </section>
              </div>
            </DialogBody>

            <DialogFooter>
              <DialogClose asChild>
                <Button variant="outline">Close details</Button>
              </DialogClose>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
