"""Makes one list of eye pictures.

    python -m ml.prepare_eyes <folder of github.com/Adiraj001/DeepLearning-Drowsiness-Detection>

- MRL Eye Dataset (part): 4,000 infrared pictures of 16 people. File names start with the person.
  A person is only in one split, so the test uses people that the model never saw.
- 1,452 phone pictures (Kaggle, "drowsiness dataset"), one random split. The file names
  do not say who it is, so the same person can be in training and test. This test is too easy.
"""

import sys
from pathlib import Path

import pandas as pd
from sklearn.model_selection import train_test_split

# Chosen by hand: some people have only open or only closed eyes, and each split needs both.
TEST_PEOPLE = {"s0013", "s0014", "s0018", "s0037"}
VALIDATION_PEOPLE = {"s0015", "s0019", "s0034"}


def read_pictures(folder: Path) -> pd.DataFrame:
    rows = []
    for name, closed in (("Open_Eyes", 0), ("Closed_Eyes", 1)):
        for path in sorted((folder / "data" / name).iterdir()):
            infrared = path.name.startswith("s00")
            rows.append(
                {"path": str(path), "closed": closed,
                 "source": "infrared" if infrared else "phone",
                 "person": path.name.split("_")[0] if infrared else path.stem}
            )  # fmt: skip
    return pd.DataFrame(rows)


def main() -> None:
    data = read_pictures(Path(sys.argv[1])).assign(split="train")
    data.loc[data["person"].isin(TEST_PEOPLE), "split"] = "test"
    data.loc[data["person"].isin(VALIDATION_PEOPLE), "split"] = "validation"
    phone = data.index[data["source"] == "phone"]
    rest, test = train_test_split(phone, test_size=0.25, random_state=3)
    data.loc[test, "split"] = "test"
    data.loc[train_test_split(rest, test_size=0.2, random_state=3)[1], "split"] = "validation"
    data.to_csv("ml/eyes.csv", index=False)
    print(
        data.groupby(["source", "split"]).agg(
            pictures=("path", "size"), closed=("closed", "mean"), people=("person", "nunique")
        )
    )


if __name__ == "__main__":
    main()
