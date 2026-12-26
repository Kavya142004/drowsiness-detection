import { useQuery } from "@tanstack/react-query";
import { Card, PageHeader, QueryState, Stat } from "../components/ui";
import { api } from "../lib/api";
import { percent } from "../lib/drive";
import { formatNumber } from "../lib/format";

type Test = {
  pictures: number;
  accuracy: number;
  auc: number;
  closed_found: number;
  open_called_closed: number;
};
type ModelCard = {
  weights: number;
  training_pictures: number;
  milliseconds: number;
  test: { face: Test; infrared: Test; phone: Test };
  people: Test & { people: number; worst_person: number };
};

export function ModelPage() {
  const card = useQuery({
    queryKey: ["model-card"],
    queryFn: () => api.get<ModelCard>("/model-card"),
    staleTime: Infinity,
  });
  return (
    <>
      <PageHeader
        title="How good is it?"
        subtitle="Three tests of the network that looks at the eyes. The most important one uses whole faces, cut out like in the app."
      />
      <QueryState query={card}>
        {(c) => (
          <div className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-3">
              <Stat
                label="Eyes in whole faces"
                value={percent(c.test.face.accuracy, 1)}
                note={`right, ${c.test.face.pictures} eyes from ordinary photos`}
              />
              <Stat
                label="People it never saw"
                value={percent(c.people.accuracy, 1)}
                note={`${c.people.people} people, each tested once. Worst person: ${percent(c.people.worst_person, 1)}`}
              />
              <Stat
                label="Size of the network"
                value={formatNumber(c.weights)}
                note={`weights, ${c.milliseconds} ms per eye`}
              />
            </div>
            <Card title="Eye network, test in detail">
              <div className="overflow-x-auto">
                <table className="w-full min-w-md">
                  <thead>
                    <tr className="border-b border-line text-left text-sm text-muted">
                      <th className="py-2 font-normal">
                        {formatNumber(c.training_pictures)} training pictures
                      </th>
                      <th className="text-right font-normal">Whole faces</th>
                      <th className="text-right font-normal">Phone</th>
                      <th className="text-right font-normal">Infrared</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line tabular-nums">
                    {(
                      [
                        ["Test pictures", (t) => formatNumber(t.pictures)],
                        [
                          "Closed eyes found",
                          (t) => percent(t.closed_found, 1),
                        ],
                        [
                          "Open eyes called closed",
                          (t) => percent(t.open_called_closed, 1),
                        ],
                      ] as [string, (t: Test) => string][]
                    ).map(([name, show]) => (
                      <tr key={name}>
                        <td className="py-2.5">{name}</td>
                        <td className="text-right font-semibold">
                          {show(c.test.face)}
                        </td>
                        <td className="text-right font-semibold">
                          {show(c.test.phone)}
                        </td>
                        <td className="text-right font-semibold">
                          {show(c.test.infrared)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="mt-4 max-w-prose text-muted">
                Do not trust the high numbers on the right too much: these
                pictures are sharp, and the phone pictures may show the same
                people in training and test. The first column is closer to
                reality, but it has only 28 faces with closed eyes. In a car
                there are also shadows, sunglasses and movement.
              </p>
            </Card>
            <Card title="How it decides">
              <ol className="max-w-prose list-decimal space-y-2 pl-5">
                <li>
                  BlazeFace finds the face and a second network finds 478 points
                  on it.
                </li>
                <li>
                  The points give the eye aspect ratio (EAR), the mouth opening
                  and the angle of the head.
                </li>
                <li>
                  Our own network looks at both eyes and says how likely they
                  are closed.
                </li>
                <li>
                  EAR and network have one vote each. Both together decide if
                  the eyes are closed.
                </li>
                <li>Simple rules with time limits decide about the alarm.</li>
              </ol>
            </Card>
            <Card title="Where it fails">
              <ul className="max-w-prose list-disc space-y-2 pl-5">
                <li>
                  Glasses in the dark: for one person with reflections on the
                  glasses, only {percent(c.people.worst_person)} of the closed
                  eyes were found. Sunglasses hide the eyes completely.
                </li>
                <li>
                  If you look down at the phone, it may think that your eyes are
                  closed.
                </li>
                <li>
                  On an old phone the networks need more time. Look at “Checked
                  in”: more than 300 ms is too slow.
                </li>
                <li>
                  The rules were tested with short videos, not in a real car.
                </li>
              </ul>
            </Card>
          </div>
        )}
      </QueryState>
    </>
  );
}
