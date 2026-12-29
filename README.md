# materials_for_mc_online

Demonstration of the yamc
material builder compiled to WebAssembly (the crate was previously called
Materials_for_MC).

The page plots macroscopic neutron cross sections for a collection of
materials. The Rust material code runs in the browser as wasm, and the nuclear
data is fetched on demand from the published Arrow files at
[yamc-data.xsplot.com](https://yamc-data.xsplot.com), from the release each
library's `latest.json` names, with every downloaded piece checked against the
sha256 its `version.json` gives. Each row of the plot
picks its own library (ENDF/B-VIII.1, JEFF-4.0, JENDL-5.0, TENDL-2025,
TENDL-2017 or FENDL-3.2d), so one material can be compared across libraries.

The online site is here: [https://shimwell.github.io/materials_for_mc_online/](https://shimwell.github.io/materials_for_mc_online/)

## Cite the nuclear data

Every macroscopic cross section the page draws is computed from an evaluated
nuclear data library, and the evaluators who made each library ask to be cited
wherever their data is used. If you use a plot or its data, cite the library
each row came from:

| Library | Cite |
| --- | --- |
| ENDF/B-VIII.1 | G.P.A. Nobre, R. Capote, M.T. Pigni et al., Nuclear Data Sheets 210 (2026) 1-224, [doi:10.1016/j.nds.2026.04.001](https://doi.org/10.1016/j.nds.2026.04.001), and the library itself, [doi:10.11578/endf/2571019](https://doi.org/10.11578/endf/2571019) |
| JEFF-4.0 | The JEFF-4.0 neutron data set, OECD Nuclear Energy Agency (2025), [doi:10.82555/e9ajn-a3p20](https://doi.org/10.82555/e9ajn-a3p20). The journal paper is in preparation, so the NEA asks for the data sets to be cited, and this page reads only the neutron one |
| JENDL-5 | O. Iwamoto et al., Journal of Nuclear Science and Technology 60 (2023) 1-60, [doi:10.1080/00223131.2022.2141903](https://doi.org/10.1080/00223131.2022.2141903). JAEA requires this citation |
| TENDL-2025, TENDL-2017 | A.J. Koning, D. Rochman, Nuclear Data Sheets 113 (2012) 2841, [doi:10.1016/j.nds.2012.11.002](https://doi.org/10.1016/j.nds.2012.11.002), and A.J. Koning et al., Nuclear Data Sheets 155 (2019) 1, [doi:10.1016/j.nds.2019.01.002](https://doi.org/10.1016/j.nds.2019.01.002) |
| FENDL-3.2d | G. Schnabel et al., Nuclear Data Sheets 193 (2024) 1-78, [doi:10.1016/j.nds.2024.01.001](https://doi.org/10.1016/j.nds.2024.01.001) |

The page says the same in three places:

- a **Cite the nuclear data** section under the plot, listing every library
  with who made it, its references and DOIs, and its terms, with the libraries
  in the current plot first and marked;
- **hover text** on each row's library dropdown, and on each library in it,
  giving the citation;
- the **download**, where every row carries `citations` (each a `reference`
  and its `doi`) and the `terms` its library is redistributed under, the same
  fields yamc and yani give a run's `data_releases`. JEFF-4.0 and JENDL-5 are
  CC BY 4.0, which asks for the credit and the licence to travel with the data.

`nuclear-data.bib` holds every reference as BibTeX, with the full author lists
the publishers registered, and is linked from the section.

The references are the ones the libraries' developers ask for, as listed by
the yamc and yani docs.
`citations.js` holds them, and is the same file in
[nuclide_cross_section_plotter.rs](https://github.com/fusion-energy/nuclide_cross_section_plotter.rs)
and [xsplot-angular-energy-distribution](https://github.com/fusion-energy/xsplot-angular-energy-distribution).

## Temperature

Each row picks a temperature as well as a library, so a material can be drawn
against itself at another temperature. The six the libraries publish are
offered, 250, 294, 600, 900, 1200 and 2500 K, all Doppler broadened from the
same evaluation; a row starts at 294 K. Plot U238 capture at 294 K and again
at 2500 K to watch the 6.67 eV resonance flatten from 345 to 138 per cm.

The 0 K grid the libraries also publish is not offered: only elastic
scattering has a 0 K table, and a macroscopic cross section always needs the
total as well.

## Building your own material

The materials the page ships with are a starting point, not the limit. **New
material** opens a builder: give it a name, list what it is made of and its
density, and it appears at the top of every material dropdown, to plot beside
the built-in ones.

A component is either an element symbol, which expands over natural abundance,
or a nuclide name, which is taken literally. Mixing them is allowed, and it is
how an enriched material is written:

| Component | Fraction |
| --- | --- |
| `Li6` | 0.6 |
| `Li7` | 0.4 |
| `Be` | 0.1 |

Fractions are relative and may be atom or weight fractions; the density can be
given in g/cm3, kg/m3 or atom/barn-cm. A material you build is saved in your
browser and is also carried in the page URL, so a plot that uses one can be
sent to someone else and will open with the composition included. Opening the
same link twice does not add it twice.

A definition is exactly the shape `materials.json` uses, so one can be pasted
into that file to make it a built-in material, or copied out of it.

Each material has an edit and a remove button, and **Remove all** clears the
lot, saying how many it will take, for coming back to a list built long enough
ago to have forgotten it.

## How the data is loaded

Each nuclide is published as a directory of Arrow IPC files, written one
record batch per temperature (`energy.arrow`) and one per reaction and
temperature (`reactions.arrow`). The directory's `version.json` carries the
byte range of every batch. The page reads that index and issues HTTP range
requests for only the energy grid of the temperature a row asks for and the
reactions it is asked to plot,
then splices the pieces into Arrow streams for the wasm reader. Choosing a new
reaction costs one small range request per nuclide rather than a reload, and no
cross section data is kept in this repository.

Heating-local (MT 901) is the one reaction the data does not carry: it is the
heating (MT 301) with the energy of the photons deposited where they are made,
so the wasm builds it from the photon data, the way yamc does when it loads a
nuclide. Choosing it fetches the photon distributions of every nuclide in the
material, 0.1 to 16 MB each: 40 MB for tungsten, 110 MB for a stainless steel.

- `index.html`, `style.css`: the page, styled like nuclide_cross_section_plotter (dark Bootstrap theme on the xsplot.com gradient)
- `vendor/`: Bootstrap and Plotly at pinned versions, served from this repository rather than a CDN, so opening the page contacts no third party besides the data host
- `privacy.html`: the privacy notice linked from the page footer
- `wasmWorker.js`: Web Worker that hosts the wasm, one message per request
- `engine.js`: fetching, splicing and the calls into the wasm material API
- `ranges.js`: byte-range planning and Arrow stream splicing, no DOM or network
- `mt_names.js`: ENDF reaction names by MT number, generated from the `endf` crate in `core`
- `libraries.js`: the libraries on offer, shared by the page and the engine
- `citations.js`: who made each library, what to cite for it and its terms; `nuclear-data.bib`: the same references as BibTeX
- `download.js`: what "Download Plot Data" writes, each row with its citations
- `temperatures.js`: the temperatures on offer, and how a label is spelled
- `custom_materials.js`: materials the user builds, with their validation and storage
- `url_state.js`: the plot and any custom materials as a URL hash
- `materials.json`: the material definitions the page ships with
- `pkg/`: the wasm package built from yamc-and-yani, with `CORE_COMMIT` naming the commit

## Running locally

```bash
python -m http.server 8000
```

then open [http://localhost:8000](http://localhost:8000). The page fetches
nuclear data from the network, so it needs internet access.

## Tests

```bash
npm ci
npm test                          # the builder, the URL, the download and the citations
npx playwright install chromium
python3 -m http.server 8000 &
node tests/e2e.mjs                # drives the page against the live data
```

## Rebuilding the wasm

`pkg/` is built from `crates/yamc-xs-wasm` of
[yamc-and-yani](https://github.com/fusion-neutronics/yamc-and-yani), checked
out beside this repository:

```bash
(cd ../yamc-and-yani/crates/yamc-xs-wasm && wasm-pack build --target web)
cp ../yamc-and-yani/crates/yamc-xs-wasm/pkg/yamc_xs_wasm{.js,.d.ts,_bg.wasm,_bg.wasm.d.ts} pkg/
git -C ../yamc-and-yani rev-parse HEAD > pkg/CORE_COMMIT
```
