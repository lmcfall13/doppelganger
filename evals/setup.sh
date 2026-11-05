#!/bin/bash

ml apptainer
ml claude-code

strings=("facebook__docusaurus-9183" "facebook__docusaurus-10130")

for s in "${strings[@]}"; do
    #echo "$s"
    mkdir "$s"
    cd "$s"
    python3 ../download_test_case.py --repoId "$s"
    cd ..
    echo "one run is done"
done