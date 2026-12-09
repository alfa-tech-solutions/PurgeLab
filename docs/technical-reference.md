# Purge Lab: technical reference

This document describes every equation and every numerical method used by the calculation engine
of `Purge_Lab.html`, exactly as implemented. It is the reference that the code cites: a comment
such as `Eq. (5.14)` in the code points to the equation with that number here.

**Scope.** Purge Lab estimates how long a multiphase flowline takes to flush the fluid of the
previous well after a new well is aligned to the test separator. It computes the steady flowing
state of the new well in the line, the time the new fluid takes to cross the line, and the time
the separator takes to wash out the old fluid. It is a screening tool: it does not solve the
transient multiphase flow equations (see [Section 11](#11-assumptions-and-limitations)).

## Contents

1. [Overview of the calculation](#1-overview-of-the-calculation)
2. [Inputs and surface rates](#2-inputs-and-surface-rates)
3. [Black-oil PVT](#3-black-oil-pvt)
4. [Single-phase wall friction](#4-single-phase-wall-friction)
5. [Holdup, flow pattern and frictional gradient](#5-holdup-flow-pattern-and-frictional-gradient)
6. [Steady flow along the line](#6-steady-flow-along-the-line)
7. [Wellhead choke](#7-wellhead-choke)
8. [Transport of the new fluid and purge criteria](#8-transport-of-the-new-fluid-and-purge-criteria)
9. [Operational checks](#9-operational-checks)
10. [Numerical methods](#10-numerical-methods)
11. [Assumptions and limitations](#11-assumptions-and-limitations)
12. [References](#12-references)
13. [Sources of each equation](#13-sources-of-each-equation)

- [Appendix A. Constants](#appendix-a-constants)
- [Appendix B. Equations and the code that implements them](#appendix-b-equations-and-the-code-that-implements-them)
- [Appendix C. Reference files](#appendix-c-reference-files)

## Conventions

- Equations are numbered by section: Eq. (3.4) is the fourth equation of Section 3.
- The engine works in SI units. Some correlations are published in field units; for those, the
  units of each symbol are given next to the equation and the conversion is part of the
  implementation (Section 3.1).
- Pressures are absolute unless written as barg. Gauge pressures entered by the user are
  converted with Eq. (2.1).
- Inclination $`\theta`$ is measured from the horizontal, positive uphill in the direction of
  flow (from the wellhead to the separator).
- "Darcy" friction factor $`f`$ and "Fanning" friction factor $`f_F = f/4`$ are both used; each
  equation says which one.
- Viscosities enter the Reynolds numbers in Pa·s; the PVT correlations return cP, and the code
  multiplies by $`10^{-3}`$.

## Notation

| Symbol                           | Meaning                                                              | Unit                                  |
| -------------------------------- | -------------------------------------------------------------------- | ------------------------------------- |
| $`A`$                            | Pipe cross-section, $`\pi D^2/4`$                                    | m²                                    |
| $`D`$                            | Internal diameter                                                    | m                                     |
| $`\varepsilon`$                  | Wall roughness; $`\varepsilon/D`$ relative roughness                 | m                                     |
| $`L`$                            | Line length                                                          | m                                     |
| $`\Delta s`$                     | Segment length along the pipe                                        | m                                     |
| $`\theta`$                       | Inclination from horizontal (positive uphill)                        | rad                                   |
| $`p`$                            | Pressure                                                             | Pa                                    |
| $`T`$                            | Temperature                                                          | K                                     |
| $`Q_o, Q_w, Q_g`$                | Oil, water, gas rates at standard conditions                         | Sm³/s                                 |
| $`q_o, q_w, q_g, q_L`$           | In-situ volumetric rates (oil, water, free gas, liquid)              | m³/s                                  |
| $`v_{SL}, v_{SG}`$               | Superficial liquid and gas velocities                                | m/s                                   |
| $`v_m`$                          | Mixture velocity $`v_{SL}+v_{SG}`$                                   | m/s                                   |
| $`\lambda_L, \lambda_G`$         | No-slip liquid and gas fractions, $`v_{SL}/v_m`$, $`v_{SG}/v_m`$     | –                                     |
| $`H_L`$                          | Liquid holdup (in-situ liquid volume fraction); $`\alpha_G = 1-H_L`$ | –                                     |
| $`u_L, u_G`$                     | Actual (in-situ) liquid and gas velocities                           | m/s                                   |
| $`\rho_L, \rho_G`$               | Liquid and gas densities                                             | kg/m³                                 |
| $`\mu_L, \mu_G`$                 | Liquid and gas viscosities                                           | Pa·s (cP in PVT)                      |
| $`\sigma`$                       | Gas-liquid surface tension                                           | N/m                                   |
| $`R_s`$                          | Solution gas-oil ratio                                               | Sm³/Sm³ (scf/STB in the correlations) |
| $`B_o, B_w, B_g`$                | Oil, water and gas formation volume factors                          | m³/Sm³                                |
| $`Z`$                            | Gas compressibility factor                                           | –                                     |
| $`\gamma_o, \gamma_g, \gamma_w`$ | Oil, gas and water specific gravities                                | –                                     |
| $`\mathrm{Re}`$                  | Reynolds number $`\rho v D_h/\mu`$                                   | –                                     |
| $`g`$                            | Gravitational acceleration                                           | m/s²                                  |
| $`t`$                            | Time after the well is aligned to the separator                      | s                                     |
| $`c`$                            | Share of new fluid in a stream (0 = all old, 1 = all new)            | –                                     |

## 1. Overview of the calculation

One call of the engine (`run`) goes through these steps, in this order:

1. **Boundary condition.** One of three, chosen in the Well test tab. In every case the
   wellhead and separator temperatures are inputs and the temperature is linear between them
   (Section 6.2).
   - **A, rate + separator** (`control = "rate"`): rate, wellhead and separator pressures are
     inputs; the line inlet pressure and the bean that passes the rate are calculated
     (Section 7.4).
   - **B, choke + wellhead** (`control = "choke"`): the bean is the input and the rate is
     solved so that the choke and the line agree (Section 7.6).
   - **C, rate + wellhead, no choke** (`control = "wellhead"`): rate and wellhead pressure are
     inputs; the line starts at the wellhead pressure and the separator pressure it delivers is
     solved (Section 6.7).
2. **Steady line.** The line is split into segments and marched from the separator, where the
   pressure is known, back to the wellhead (Section 6). Each segment uses PVT (Section 3), a
   holdup model (Section 5) and the pressure gradient (Eq. 6.9). The march also integrates the
   liquid inventory, the transit times and the dispersion of the arrival time (Section 6.5).
3. **Feasibility and choke.** The line inlet pressure is compared with the wellhead pressure,
   and the choke bean needed for the rate (or the rate set by the bean) is computed
   (Sections 7 and 9).
4. **Transport.** The new fluid crosses the line as a dispersed front (Eq. 8.1), then washes out
   the separator, modelled as well-mixed stages in series (Eq. 8.4). The purge time follows from
   the chosen criterion: share of new fluid (Eq. 8.7) or stable meter readings (Eqs. 8.8 to
   8.10).
5. **Checks.** Liquid loading, terrain slugging and the other operational checks
   (Section 9).

The page runs the engine again for the studies: the model range runs all 9 combinations of 3
holdup models and 3 PVT correlations, the sensitivity sweep runs one case per point, and the
maximum rate (Section 9.2) solves for the rate that uses all of the wellhead pressure.

## 2. Inputs and surface rates

### 2.1 Pressures and geometry

Gauge pressures (wellhead, separator, measured line pressure) are converted to absolute
pressures with the standard atmosphere:

```math
p\,[\mathrm{Pa}] = \left(p\,[\mathrm{barg}] + 1.01325\right)\times 10^{5}
\qquad\text{(2.1)}
```

The internal diameter is entered in inches and the roughness in millimetres:

```math
D = 0.0254\,D_{\mathrm{in}}, \qquad A = \frac{\pi D^2}{4}, \qquad
\frac{\varepsilon}{D} = \frac{\varepsilon_{\mathrm{mm}}/1000}{D}
\qquad\text{(2.2)}
```

**Pipe sections.** The line can be made of several sections with different diameters, materials
and roughness. The first section starts at the wellhead and has the diameter and roughness of
the Flow tab; each further section starts at a given distance and runs to the start of the next
one, or to the separator. Eq. (2.2) gives $`D`$, $`A`$ and $`\varepsilon/D`$ of each section,
and every segment of Section 6.1 takes those of the section it belongs to. Choosing a material
sets a typical absolute roughness, which can then be changed; only the roughness enters the
calculation:

| Material                    | $`\varepsilon`$, mm | $`\varepsilon`$, ft (`MO44`) |
| --------------------------- | ------------------- | ---------------------------- |
| Carbon steel, commercial    | 0.046               | 0.00015                      |
| Galvanized iron             | 0.15                | 0.0005                       |
| Cast iron                   | 0.26                | 0.00085                      |
| Drawn tubing (and plastics) | 0.0015              | 0.000005                     |

### 2.2 Surface rates

The well stream is described at standard conditions (15.56 °C and 101.325 kPa) by one rate plus
the water cut and a gas ratio. The water cut is limited to avoid a division by zero:

```math
w = \min\left(\max\left(\frac{\mathrm{BSW}}{100}, 0\right), 0.999\right)
\qquad\text{(2.3)}
```

**Oil mode** (oil rate $`q_o`$ in Sm³/d, BSW, producing GOR $`R_{GO}`$ in Sm³/Sm³):

```math
Q_o = \frac{q_o}{86400}, \qquad Q_w = \frac{Q_o\,w}{1-w}, \qquad Q_g = Q_o\,R_{GO}
\qquad\text{(2.4)}
```

**Liquid mode** (liquid rate $`q_L`$ in Sm³/d, BSW, gas-liquid ratio $`R_{GL}`$ in Sm³/Sm³):

```math
Q_L = \frac{q_L}{86400}, \qquad Q_o = Q_L(1-w), \qquad Q_w = Q_L\,w, \qquad Q_g = Q_L\,R_{GL}
\qquad\text{(2.5)}
```

In both modes the producing gas-oil ratio, which fixes the bubble point of the oil (Eq. 3.7), is

```math
\mathrm{GOR} = \frac{Q_g}{Q_o}, \qquad R_{sb} = 5.6146\,\mathrm{GOR}\ \ [\mathrm{scf/STB}]
\qquad\text{(2.6)}
```

All the gas of the stream is assumed to come with the oil: the water carries no dissolved gas.

**Gas mode** (gas well; gas rate $`q_g`$ in Sm³/d, BSW, gas-liquid ratio $`R_{GL}`$ in
Sm³/Sm³), the liquid follows from the gas, as in liquid mode:

```math
Q_g = \frac{q_g}{86400}, \qquad Q_L = \frac{Q_g}{R_{GL}}, \qquad Q_o = Q_L(1-w), \qquad Q_w = Q_L\,w
\qquad\text{(2.7)}
```

The stock-tank condensate is treated as a light black oil, with the API gravity of the Fluid tab,
and Eq. (2.6) gives its GOR. With the dry-gas option, $`Q_L = 0`$: the well is 100 % gas, every
segment is single-phase gas (Eq. 6.7) and the purge is set by the gas alone (Section 8.1). Two choices are fixed in gas mode: the choke uses Sachdeva et al.
(Gilbert's correlation is a liquid-rate fit), and the purge criterion is the share of new fluid
(Section 8.3), because the meters criterion reads BSW and GOR.

## 3. Black-oil PVT

The black-oil model describes the in-situ fluid by three pseudo-components with fixed surface
properties: stock-tank oil (gravity API), separator gas (gravity $`\gamma_g`$) and water
(gravity $`\gamma_w`$). Gas dissolves in the oil according to the solution gas-oil ratio. The
correlations below are evaluated at the local pressure and temperature of each segment, and
again upstream of the choke.

### 3.1 Units of the correlations

The correlations are published in field units. The engine converts the local state before
calling them:

```math
p_{\mathrm{psia}} = \frac{p}{6894.757}, \qquad
T_F = 1.8\,(T - 273.15) + 32, \qquad
T_R = 1.8\,T
\qquad\text{(3.1)}
```

The oil specific gravity follows from the API gravity:

```math
\gamma_o = \frac{141.5}{131.5 + \mathrm{API}}
\qquad\text{(3.2)}
```

In Sections 3.2 to 3.7, $`p`$ is in psia, $`T`$ in °F (°R where noted), $`R_s`$ in scf/STB and
$`B_o`$ in bbl/STB (equal to m³/Sm³).

### 3.2 Solution gas-oil ratio

Three correlations are available; the user picks one (`pvt` = `standing`, `vb` or `glaso`).
Each gives the gas dissolved in saturated oil at pressure $`p`$.

**Standing:** the equation form of Standing's (1947) correlation published by Standing (1981):

```math
R_{s,\mathrm{sat}} = \gamma_g\left[\left(\frac{p}{18.2} + 1.4\right)
10^{\,0.0125\,\mathrm{API} - 0.00091\,T}\right]^{1.2048}
\qquad\text{(3.3)}
```

**Vasquez & Beggs (1980):**

```math
R_{s,\mathrm{sat}} = C_1\,\gamma_g\,p^{C_2}\exp\!\left(\frac{C_3\,\mathrm{API}}{T + 460}\right)
\qquad\text{(3.4)}
```

| Range    | $`C_1`$ | $`C_2`$ | $`C_3`$ |
| -------- | ------- | ------- | ------- |
| API ≤ 30 | 0.0362  | 1.0937  | 25.724  |
| API > 30 | 0.0178  | 1.187   | 23.931  |

Vasquez & Beggs define $`\gamma_g`$ as the gas gravity corrected to a separator pressure of
100 psig. The engine uses the gas gravity entered by the user without that correction.

**Glasø (1980):** the correlation is written for the bubble-point pressure; inverted for
$`R_s`$ it reads

```math
\log_{10} p_b^{*} = 2.8869 - \sqrt{14.1811 - 3.3093\,\log_{10} p}
\qquad\text{(3.5)}
```

```math
R_{s,\mathrm{sat}} = \gamma_g\left[\frac{\mathrm{API}^{0.989}}{T^{0.172}}\,p_b^{*}\right]^{1.2255}
\qquad\text{(3.6)}
```

The square root is protected: when $`14.1811 - 3.3093\log_{10}p < 0`$ the argument is set to
zero.

**Bubble point.** The oil cannot dissolve more gas than the stream carries. Above the bubble
point the oil is undersaturated and all the gas is in solution:

```math
R_s = \min\left(R_{s,\mathrm{sat}},\ R_{sb}\right), \qquad
\text{saturated} \iff R_{s,\mathrm{sat}} < R_{sb}
\qquad\text{(3.7)}
```

with $`R_{sb}`$ the producing GOR of Eq. (2.6). The engine returns $`R_s`$ in Sm³/Sm³, that is
$`R_s/5.6146`$.

### 3.3 Oil formation volume factor

The oil formation volume factor is evaluated with the same correlation family, at the
$`R_s`$ of Eq. (3.7). Above the bubble point $`R_s = R_{sb}`$, so $`B_o = B_{ob}`$: the
compressibility of the undersaturated oil is neglected.

**Standing (1981)**, equation form of the 1947 correlation:

```math
B_o = 0.9759 + 1.2\times10^{-4}\left[R_s\sqrt{\frac{\gamma_g}{\gamma_o}} + 1.25\,T\right]^{1.2}
\qquad\text{(3.8)}
```

**Vasquez & Beggs (1980):**

```math
B_o = 1 + C_4 R_s + (T - 60)\,\frac{\mathrm{API}}{\gamma_g}\,\left(C_5 + C_6 R_s\right)
\qquad\text{(3.9)}
```

| Range    | $`C_4`$                | $`C_5`$                | $`C_6`$                 |
| -------- | ---------------------- | ---------------------- | ----------------------- |
| API ≤ 30 | $`4.677\times10^{-4}`$ | $`1.751\times10^{-5}`$ | $`-1.811\times10^{-8}`$ |
| API > 30 | $`4.670\times10^{-4}`$ | $`1.100\times10^{-5}`$ | $`1.337\times10^{-9}`$  |

**Glasø (1980):**

```math
B_{ob}^{*} = R_s\left(\frac{\gamma_g}{\gamma_o}\right)^{0.526} + 0.968\,T
\qquad\text{(3.10)}
```

```math
\log_{10}\left(B_o - 1\right) = -6.58511 + 2.91329\,\log_{10} B_{ob}^{*}
- 0.27683\left(\log_{10} B_{ob}^{*}\right)^2
\qquad\text{(3.11)}
```

with $`B_{ob}^{*}`$ limited below by 1 before the logarithm.

### 3.4 Gas: compressibility, volume factor and density

**Pseudo-critical properties**, Sutton (1985), in psia and °R (Sutton's Eq. 14 has 131.0; the code uses
131.07, the value found in most textbooks, see Section 13):

```math
p_{pc} = 756.8 - 131.07\,\gamma_g - 3.6\,\gamma_g^2
\qquad\text{(3.12)}
```

```math
T_{pc} = 169.2 + 349.5\,\gamma_g - 74.0\,\gamma_g^2
\qquad\text{(3.13)}
```

with the pseudo-reduced pressure and temperature $`p_{pr} = p/p_{pc}`$ and
$`T_{pr} = T_R/T_{pc}`$.

**Z factor**, Dranchuk & Abou-Kassem (1975). The equation of state is written in terms of the
reduced density

```math
\rho_r = \frac{0.27\,p_{pr}}{Z\,T_{pr}}
\qquad\text{(3.14)}
```

```math
Z = 1 + c_1\rho_r + c_2\rho_r^2 - c_3\rho_r^5 + c_4(\rho_r)
\qquad\text{(3.15)}
```

with the coefficients

```math
\begin{aligned}
c_1 &= A_1 + \frac{A_2}{T_{pr}} + \frac{A_3}{T_{pr}^3} + \frac{A_4}{T_{pr}^4} + \frac{A_5}{T_{pr}^5},
\qquad
c_2 = A_6 + \frac{A_7}{T_{pr}} + \frac{A_8}{T_{pr}^2},
\qquad
c_3 = A_9\left(\frac{A_7}{T_{pr}} + \frac{A_8}{T_{pr}^2}\right),\\
c_4 &= A_{10}\left(1 + A_{11}\rho_r^2\right)\frac{\rho_r^2}{T_{pr}^3}\exp\left(-A_{11}\rho_r^2\right)
\end{aligned}
\qquad\text{(3.16)}
```

| $`A_1`$ | $`A_2`$ | $`A_3`$ | $`A_4`$ | $`A_5`$  | $`A_6`$ | $`A_7`$ | $`A_8`$ | $`A_9`$ | $`A_{10}`$ | $`A_{11}`$ |
| ------- | ------- | ------- | ------- | -------- | ------- | ------- | ------- | ------- | ---------- | ---------- |
| 0.3265  | −1.0700 | −0.5339 | 0.01569 | −0.05165 | 0.5475  | −0.7361 | 0.1844  | 0.1056  | 0.6134     | 0.7210     |

Eqs. (3.14) and (3.15) are combined into one equation in $`\rho_r`$, solved by Newton's method
(Section 10.2):

```math
F(\rho_r) = 1 + c_1\rho_r + c_2\rho_r^2 - c_3\rho_r^5 + c_4(\rho_r) - \frac{0.27\,p_{pr}}{\rho_r\,T_{pr}} = 0
\qquad\text{(3.17)}
```

**Gas formation volume factor and density** (SI):

```math
B_g = \frac{p_{sc}}{p}\,\frac{T}{T_{sc}}\,Z
\qquad\text{(3.18)}
```

```math
\rho_G = \frac{p\,M_g}{Z\,R\,T}, \qquad M_g = 28.97\,\gamma_g\times10^{-3}\ \mathrm{kg/mol}
\qquad\text{(3.19)}
```

with $`p_{sc}`$ = 101 325 Pa, $`T_{sc}`$ = 288.706 K and $`R`$ = 8.314462 J/(mol·K).

### 3.5 Live-oil density

The in-situ oil is the stock-tank oil plus its dissolved gas, in the volume $`B_o`$:

```math
\rho_o = \frac{\gamma_o\,\rho_{w,sc} + R_s\,\gamma_g\,\rho_{air,sc}}{B_o}
\qquad\text{(3.20)}
```

with $`R_s`$ in Sm³/Sm³, $`\rho_{w,sc}`$ = 999.0 kg/m³ and $`\rho_{air,sc}`$ = 1.2232 kg/m³.

### 3.6 Water

**Formation volume factor** of gas-free water: the product form of McCain (1990), Eq. (16-1), with
the polynomial fits of McCain (1991) for its two terms; $`p`$ in psia and $`T`$ in °F:

```math
\Delta V_{wT} = -1.0001\times10^{-2} + 1.33391\times10^{-4}\,T + 5.50654\times10^{-7}\,T^2
\qquad\text{(3.21)}
```

```math
\Delta V_{wp} = -1.95301\times10^{-9}\,pT - 1.72834\times10^{-13}\,p^2T
- 3.58922\times10^{-7}\,p - 2.25341\times10^{-10}\,p^2
\qquad\text{(3.22)}
```

```math
B_w = \left(1 + \Delta V_{wp}\right)\left(1 + \Delta V_{wT}\right)
\qquad\text{(3.23)}
```

**Density:**

```math
\rho_w = \frac{\gamma_w\,\rho_{w,sc}}{B_w}
\qquad\text{(3.24)}
```

### 3.7 Viscosities

**Dead oil**, Beggs & Robinson (1975), $`T`$ in °F, result in cP:

```math
x = 10^{\,3.0324 - 0.02023\,\mathrm{API}}\;T^{-1.163}, \qquad \mu_{od} = 10^{x} - 1
\qquad\text{(3.25)}
```

**Live oil**, Beggs & Robinson (1975), $`R_s`$ in scf/STB:

```math
\mu_o = 10.715\,(R_s + 100)^{-0.515}\;\mu_{od}^{\;5.44\,(R_s + 150)^{-0.338}}
\qquad\text{(3.26)}
```

Above the bubble point the oil viscosity is kept at its bubble-point value (no undersaturated
correction).

**Water**, $`T`$ in °F, result in cP (van Wingen, 1950, as given by Al-Safran & Brill, 2017, Eq.
B-53):

```math
\mu_w = \exp\left(1.003 - 1.479\times10^{-2}\,T + 1.982\times10^{-5}\,T^2\right)
\qquad\text{(3.27)}
```

**Gas**, Lee, Gonzalez & Eakin (1966), with $`T_R`$ in °R, $`M = 28.97\,\gamma_g`$ in g/mol and
$`\rho_G`$ in g/cm³, result in cP:

```math
K = \frac{(9.4 + 0.02\,M)\,T_R^{1.5}}{209 + 19\,M + T_R}
\qquad\text{(3.28)}
```

```math
X = 3.5 + \frac{986}{T_R} + 0.01\,M, \qquad Y = 2.4 - 0.2\,X
\qquad\text{(3.29)}
```

```math
\mu_G = 10^{-4}\,K\exp\left(X\,\rho_G^{\,Y}\right)
\qquad\text{(3.30)}
```

The gas-liquid surface tension $`\sigma`$ is not computed: it is an input, in mN/m, converted
to N/m.

### 3.8 Liquid viscosity and emulsion

Oil and water flow as one liquid (Section 6.3). With $`w`$ the in-situ water fraction of the
liquid, $`w = q_w/(q_o + q_w)`$, its viscosity is set by the emulsion option.

**No emulsion** (default): the volume-weighted average of the two phases,

```math
\mu_L = (1 - w)\,\mu_o + w\,\mu_w
\qquad\text{(3.31)}
```

**Brinkman emulsion.** The drops of the dispersed phase raise the viscosity of the continuous
phase (Brinkman, 1952):

```math
\mu_L = \mu_c\left(1 - \phi_d\right)^{-2.5}
\qquad\text{(3.32)}
```

with $`\mu_c`$ the viscosity of the continuous phase and $`\phi_d`$ the volume fraction of the
dispersed one. Below the inversion water fraction $`w_I`$ the oil is continuous (water-in-oil,
$`\mu_c = \mu_o`$, $`\phi_d = w`$); at and above it the water is continuous (oil-in-water,
$`\mu_c = \mu_w`$, $`\phi_d = 1 - w`$). The inversion is either an input or, by default, the
water fraction at which the two branches of Eq. (3.32) give the same viscosity:

```math
\mu_o\left(1 - w_I\right)^{-2.5} = \mu_w\,w_I^{-2.5}
\quad\Longrightarrow\quad
w_I = \frac{\tilde\mu^{0.4}}{1 + \tilde\mu^{0.4}}, \qquad \tilde\mu = \frac{\mu_o}{\mu_w}
\qquad\text{(3.33)}
```

This is the equal-density form of the inversion criterion of Brauner & Ullmann (2002). A more
viscous oil inverts at a higher water cut: $`\tilde\mu = 10`$ gives $`w_I = 0.72`$. Since
$`\mu_o`$ falls with temperature, $`w_I`$ is evaluated in each segment. Eq. (3.32) grows
quickly near the inversion (at $`\phi_d = 0.6`$ the viscosity is 9.9 times that of the
continuous phase), which is the observed peak of emulsion viscosity, but its height depends on
drop size and stabilisers that the model does not know.

## 4. Single-phase wall friction

Every wall and interfacial shear stress in the engine uses one friction-factor function of the
Reynolds number and the relative roughness.

**Reynolds number** on a hydraulic diameter $`D_h`$:

```math
\mathrm{Re} = \frac{\rho\,v\,D_h}{\mu}
\qquad\text{(4.1)}
```

**Turbulent flow**, Haaland (1983), Darcy friction factor:

```math
\frac{1}{\sqrt{f_{\mathrm{H}}}} = -1.8\,\log_{10}\left[\frac{6.9}{\mathrm{Re}}
+ \left(\frac{\varepsilon/D}{3.7}\right)^{1.11}\right]
\qquad\text{(4.2)}
```

**Darcy friction factor over the whole range of Re.** Laminar flow up to
$`\mathrm{Re}_{lam}`$ = 2300, Haaland from $`\mathrm{Re}_{turb}`$ = 4000, and a linear blend in
$`\mathrm{Re}`$ between the two values in the transition range:

```math
f(\mathrm{Re}, \varepsilon/D) =
\begin{cases}
0 & \mathrm{Re} < 10^{-9} \\[4pt]
\dfrac{64}{\mathrm{Re}} & \mathrm{Re} \le 2300 \\[8pt]
(1-w)\,\dfrac{64}{2300} + w\,f_{\mathrm{H}}(4000, \varepsilon/D),
\quad w = \dfrac{\mathrm{Re} - 2300}{4000 - 2300} & 2300 < \mathrm{Re} < 4000 \\[8pt]
f_{\mathrm{H}}(\mathrm{Re}, \varepsilon/D) & \mathrm{Re} \ge 4000
\end{cases}
\qquad\text{(4.3)}
```

The blend makes $`f`$ continuous. A plain switch at Re = 2300 would make $`f`$ jump by about
75 % in a smooth pipe (from 0.028 to 0.049), and the root finders of Section 5 could then stop
on the jump instead of on a root (Section 10.3).

**Fanning friction factor**, used in the shear stresses of Section 5:

```math
f_F = \frac{f}{4}
\qquad\text{(4.4)}
```

For $`\mathrm{Re} < 10^{-9}`$ the code returns the laminar value at $`\mathrm{Re} = 10^{-9}`$
instead of zero, so that a stagnant layer still opposes motion.

The frictional pressure gradient of a single phase, or of a mixture treated as one fluid, is
the Darcy-Weisbach equation:

```math
\left(\frac{dp}{dx}\right)_f = \frac{f\,\rho\,v^2}{2D}
\qquad\text{(4.5)}
```

## 5. Holdup, flow pattern and frictional gradient

### 5.1 Common definitions

In each segment the closure receives the superficial velocities, the in-situ properties and the
geometry, and returns the liquid holdup $`H_L`$ and the frictional gradient
$`(dp/dx)_f`$ (before the acceleration factor of Eq. 6.10).

```math
v_{SL} = \frac{q_L}{A}, \qquad v_{SG} = \frac{q_g}{A}, \qquad v_m = v_{SL} + v_{SG}, \qquad
\lambda_L = \frac{v_{SL}}{v_m}, \qquad \lambda_G = 1 - \lambda_L
\qquad\text{(5.1)}
```

No-slip (homogeneous) mixture properties weight the phases by $`\lambda`$; slip mixture
properties weight them by the holdup:

```math
\rho_{ns} = \rho_L\lambda_L + \rho_G\lambda_G, \qquad \mu_{ns} = \mu_L\lambda_L + \mu_G\lambda_G
\qquad\text{(5.2)}
```

```math
\rho_s = \rho_L H_L + \rho_G (1 - H_L), \qquad \mu_s = \mu_L H_L + \mu_G (1 - H_L)
\qquad\text{(5.3)}
```

The in-situ phase velocities are

```math
u_L = \frac{v_{SL}}{H_L}, \qquad u_G = \frac{v_{SG}}{1 - H_L}
\qquad\text{(5.4)}
```

Three closures are available (`holdup` = `fp`, `df` or `bb`): the flow-pattern model
(Section 5.3, default), drift-flux (Section 5.4) and Beggs & Brill (Section 5.5).

### 5.2 Elongated-bubble velocity, Bendiksen (1984)

Used by the slug closure (Eq. 5.29) and by the drift-flux model (Eq. 5.34). With the mixture
Froude number $`\mathrm{Fr}_m = v_m/\sqrt{gD}`$:

```math
\begin{cases}
C_0 = 1.05 + 0.15\sin^2\theta, \quad v_d = \left(0.35\sin\theta + 0.54\cos\theta\right)\sqrt{gD}
& \mathrm{Fr}_m < 3.5 \\[6pt]
C_0 = 1.2, \quad v_d = 0.35\sin\theta\,\sqrt{gD} & \mathrm{Fr}_m \ge 3.5
\end{cases}
\qquad\text{(5.5)}
```

$`C_0`$ is the distribution parameter and $`v_d`$ the drift velocity of the bubble nose.

### 5.3 Flow-pattern (mechanistic) model

The structure follows Xiao, Shoham & Brill (1990): the flow pattern is identified first, from
physical transition criteria, and the closure of that pattern then gives the holdup and the
friction. The patterns are tested in this order, and the first one that is physically possible
is used:

1. **Stratified**, if the Taitel & Dukler (1976) layer exists and is stable (Section 5.3.1).
2. **Dispersed bubble**, if turbulence breaks the gas into small bubbles (Section 5.3.2).
3. **Annular**, if a thin, stable film exists (Section 5.3.3).
4. **Slug** otherwise (Section 5.3.4).

#### 5.3.1 Stratified flow

The liquid flows in a layer of height $`h_L`$ at the bottom of the pipe and the gas above it.
The geometry is a function of the dimensionless level $`\tilde h = h_L/D`$. With
$`x = 2\tilde h - 1`$:

```math
S_L = D\left(\pi - \arccos x\right), \qquad S_G = \pi D - S_L, \qquad S_i = D\sqrt{1 - x^2}
\qquad\text{(5.6)}
```

```math
A_L = \frac{D^2}{4}\left(\pi - \arccos x + x\sqrt{1 - x^2}\right), \qquad A_G = A - A_L
\qquad\text{(5.7)}
```

$`S_L`$ and $`S_G`$ are the wetted perimeters of liquid and gas, $`S_i`$ the width of the
interface, and $`A_L`$, $`A_G`$ the areas of the two layers. The hydraulic diameters follow the
usual convention: the liquid is an open channel, the gas a closed duct that includes the
interface:

```math
D_L = \frac{4A_L}{S_L}, \qquad D_G = \frac{4A_G}{S_G + S_i}
\qquad\text{(5.8)}
```

**Velocities and shear stresses.**

```math
u_L = \frac{v_{SL}A}{A_L}, \qquad u_G = \frac{v_{SG}A}{A_G}
\qquad\text{(5.9)}
```

```math
\tau_{WL} = \frac{f_{F,L}\,\rho_L u_L^2}{2}, \qquad
\tau_{WG} = \frac{f_{F,G}\,\rho_G u_G^2}{2}, \qquad
\tau_i = \frac{f_{F,i}\,\rho_G\,(u_G - u_L)\,\lvert u_G - u_L\rvert}{2}
\qquad\text{(5.10)}
```

$`f_{F,L}`$ and $`f_{F,G}`$ are Fanning factors (Eq. 4.4) with the wall roughness, on
$`\mathrm{Re}_L = \rho_L u_L D_L/\mu_L`$ and $`\mathrm{Re}_G = \rho_G u_G D_G/\mu_G`$.

**Interfacial friction**, Andritsos & Hanratty (1987). Below the onset of large waves the
interface behaves like a smooth wall; above it, the waves raise the friction:

```math
f_{F,i} =
\begin{cases}
f_{F,Gs} & v_{SG} \le v_{SG,t} \\[4pt]
f_{F,Gs}\left[1 + 15\sqrt{\tilde h}\left(\dfrac{v_{SG}}{v_{SG,t}} - 1\right)\right] & v_{SG} > v_{SG,t}
\end{cases}
\qquad\text{(5.11)}
```

```math
v_{SG,t} = 5\sqrt{\frac{\rho_{G,atm}}{\rho_G}}\ \ \mathrm{m/s}, \qquad \rho_{G,atm} = 1.2\ \mathrm{kg/m^3}
\qquad\text{(5.12)}
```

$`f_{F,Gs}`$ is the gas Fanning factor at $`\mathrm{Re}_G`$ for a smooth pipe
($`\varepsilon = 0`$): the interface is a liquid surface and does not take the wall roughness.

**Combined momentum balance**, Taitel & Dukler (1976). Eliminating the pressure gradient
between the momentum equations of the two layers gives one equation in $`\tilde h`$:

```math
F(\tilde h) = \frac{\tau_{WG}S_G}{A_G} - \frac{\tau_{WL}S_L}{A_L}
+ \tau_i S_i\left(\frac{1}{A_L} + \frac{1}{A_G}\right) - (\rho_L - \rho_G)\,g\sin\theta = 0
\qquad\text{(5.13)}
```

The equation can have up to three roots in upward inclined flow. The engine takes the smallest
one (Section 10.3). If there is no root, stratified flow is not possible.

**Stability**, Taitel & Dukler (1976). Finite waves on the layer grow into slugs (Kelvin-Helmholtz
instability) unless

```math
u_G < C_2\sqrt{\frac{(\rho_L - \rho_G)\,g\cos\theta\,A_G}{\rho_G\,\dfrac{dA_L}{dh_L}}},
\qquad C_2 = 1 - \tilde h, \qquad \frac{dA_L}{dh_L} = S_i
\qquad\text{(5.14)}
```

**Closure** when the layer exists and is stable:

```math
H_L = \frac{A_L}{A}, \qquad \left(\frac{dp}{dx}\right)_f = \frac{\tau_{WL}S_L + \tau_{WG}S_G}{A}
\qquad\text{(5.15)}
```

#### 5.3.2 Dispersed bubble flow

Barnea (1986). The gas is dispersed into small bubbles when turbulence breaks bubbles below the
size at which they would deform or migrate to the top of the pipe. The largest stable bubble
in turbulent flow is

```math
d_{max} = \left(0.725 + 4.15\sqrt{\lambda_G}\right)\left(\frac{\sigma}{\rho_L}\right)^{0.6}
\left(\frac{2 f_{F,m} v_m^3}{D}\right)^{-0.4}
\qquad\text{(5.16)}
```

with $`f_{F,m}`$ the Fanning factor at $`\mathrm{Re} = \rho_L v_m D/\mu_L`$ (liquid properties,
wall roughness). The two critical sizes are the bubble that starts to deform,

```math
d_{CD} = 2\sqrt{\frac{0.4\,\sigma}{(\rho_L - \rho_G)\,g}}
\qquad\text{(5.17)}
```

and the bubble that migrates to the upper wall by buoyancy,

```math
d_{CB} = \frac{3}{8}\,\frac{\rho_L}{\rho_L - \rho_G}\,\frac{f_{F,m}\,v_m^2}{g\,\lvert\cos\theta\rvert}
\qquad\text{(5.18)}
```

($`d_{CB} = \infty`$ when $`\lvert\cos\theta\rvert \le 10^{-3}`$, near-vertical pipe). The flow
is dispersed bubble if

```math
\lambda_G < 0.52 \quad\text{and}\quad d_{max} < \min\left(d_{CD},\, d_{CB}\right)
\qquad\text{(5.19)}
```

The limit $`\lambda_G < 0.52`$ is the maximum packing of the bubbles. The closure assumes no
slip:

```math
H_L = \lambda_L, \qquad \left(\frac{dp}{dx}\right)_f = \frac{f\,\rho_{ns}\,v_m^2}{2D},
\quad f = f(\rho_{ns}v_m D/\mu_{ns},\ \varepsilon/D)
\qquad\text{(5.20)}
```

#### 5.3.3 Annular flow

The liquid flows as a film of thickness $`\delta`$ on the wall and the gas in the core.
Droplet entrainment is neglected. The geometry is

```math
A_L = \pi\delta(D - \delta), \qquad A_C = A - A_L, \qquad S_L = \pi D, \qquad S_i = \pi(D - 2\delta)
\qquad\text{(5.21)}
```

```math
u_L = \frac{v_{SL}A}{A_L}, \qquad u_C = \frac{v_{SG}A}{A_C}, \qquad
D_L = \frac{4\delta(D - \delta)}{D}, \qquad D_C = D - 2\delta
\qquad\text{(5.22)}
```

The wall shear stress uses the film Reynolds number and the wall roughness; the interfacial
friction follows Wallis (1969), on the smooth-pipe factor of the core:

```math
\tau_{WL} = \frac{f_{F,L}\,\rho_L u_L^2}{2}, \qquad
f_{F,i} = f_{F}\!\left(\frac{\rho_G u_C D_C}{\mu_G},\,0\right)\left(1 + 300\,\frac{\delta}{D}\right), \qquad
\tau_i = \frac{f_{F,i}\,\rho_G\,(u_C - u_L)\,\lvert u_C - u_L\rvert}{2}
\qquad\text{(5.23)}
```

The combined momentum balance of film and core gives one equation in $`\delta`$:

```math
F(\delta) = \tau_i S_i\left(\frac{1}{A_L} + \frac{1}{A_C}\right) - \frac{\tau_{WL}S_L}{A_L}
- (\rho_L - \rho_G)\,g\sin\theta = 0
\qquad\text{(5.24)}
```

solved for the thinnest film with $`\delta \le D/4`$ (Section 10.3). The closure is

```math
H_L = \frac{A_L}{A}, \qquad \left(\frac{dp}{dx}\right)_f = \frac{\tau_{WL}S_L}{A}
\qquad\text{(5.25)}
```

**Transition to slug**, Barnea (1986, 1987). Annular flow is accepted only if the film is thin
enough not to bridge the pipe and is stable. With the superficial pressure gradients of each
phase flowing alone in a smooth pipe,

```math
\left(\frac{dp}{dx}\right)_{SL} = \frac{2 f_{F}(\rho_L v_{SL} D/\mu_L,\,0)\,\rho_L v_{SL}^2}{D}, \qquad
\left(\frac{dp}{dx}\right)_{SG} = \frac{2 f_{F}(\rho_G v_{SG} D/\mu_G,\,0)\,\rho_G v_{SG}^2}{D}
\qquad\text{(5.26)}
```

the Lockhart-Martinelli parameter and the gravity parameter are

```math
X^2 = \frac{(dp/dx)_{SL}}{(dp/dx)_{SG}}, \qquad
Y = \frac{(\rho_L - \rho_G)\,g\sin\theta}{(dp/dx)_{SG}}
\qquad\text{(5.27)}
```

and annular flow is accepted if

```math
H_L < 0.24 \quad\text{and}\quad Y < \frac{(2 - 1.5H_L)\,X^2}{H_L^3\,(1 - 1.5H_L)}
\qquad\text{(5.28)}
```

The first condition is Barnea's blockage criterion: a film that holds more than about half of
the maximum liquid fraction of a slug body (0.48) bridges the pipe. The second is the film
stability criterion.

#### 5.3.4 Slug flow

Taitel & Barnea (1990). The flow is a train of slug units: a liquid slug body carrying small
bubbles, followed by an elongated (Taylor) bubble over a liquid film. The elongated bubble moves
at the Bendiksen velocity of Eq. (5.5):

```math
v_t = C_0 v_m + v_d
\qquad\text{(5.29)}
```

The liquid holdup in the slug body, Gregory, Nicholson & Aziz (1978), with $`v_m`$ in m/s:

```math
H_{Ls} = \frac{1}{1 + \left(v_m/8.66\right)^{1.39}}
\qquad\text{(5.30)}
```

The small bubbles in the slug body move at (Xiao et al., 1990, Eq. 38)

```math
v_b = 1.2\,v_m + 1.53\left[\frac{g\,\sigma\,(\rho_L - \rho_G)}{\rho_L^2}\right]^{1/4}
H_{Ls}^{0.1}\sin\theta
\qquad\text{(5.31)}
```

**Unit-average void fraction.** Count the gas that crosses a plane moving with the elongated
bubbles at $`v_t`$. In the frame of that plane the slug unit is steady, so the gas flux through
the plane is the same in the slug body and averaged over the unit. Writing this balance for the
gas, with $`\alpha_U = 1 - H_{LU}`$ the void fraction averaged over the unit, gives

```math
\alpha_G = \frac{v_{SG} + (v_t - v_b)(1 - H_{Ls})}{v_t}, \qquad H_L = 1 - \alpha_G
\qquad\text{(5.32)}
```

$`\alpha_G`$ is limited to $`[0,\ 0.999]`$. The frictional gradient is taken on the unit as a
whole, with the slip mixture properties of Eq. (5.3):

```math
\left(\frac{dp}{dx}\right)_f = \frac{f\,\rho_s\,v_m^2}{2D},
\qquad f = f(\rho_s v_m D/\mu_s,\ \varepsilon/D)
\qquad\text{(5.33)}
```

This is a simplification of the Taitel & Barnea model, which applies the wall friction to the
slug body and the film separately.

### 5.4 Drift-flux model

Zuber & Findlay (1965), with the Bendiksen parameters of Eq. (5.5) in every flow pattern:

```math
\alpha_G = \frac{v_{SG}}{C_0 v_m + v_d}, \qquad H_L = 1 - \alpha_G
\qquad\text{(5.34)}
```

The denominator is limited below by $`10^{-6}`$ m/s, $`\alpha_G`$ to $`[0,\ 0.999]`$, and
$`\alpha_G = 1`$ when there is no liquid. The frictional gradient uses the slip mixture, as in
Eq. (5.33):

```math
\left(\frac{dp}{dx}\right)_f = \frac{f\,\rho_s\,v_m^2}{2D},
\qquad f = f(\rho_s v_m D/\mu_s,\ \varepsilon/D)
\qquad\text{(5.35)}
```

The drift-flux model has no flow-pattern map. For display only, the pattern shown with this
model is the one of the Beggs & Brill horizontal map (Eq. 5.37) at the same velocities.

### 5.5 Beggs & Brill (1973)

**Flow parameters:**

```math
\lambda_L = \frac{v_{SL}}{v_m}, \qquad \mathrm{Fr} = \frac{v_m^2}{gD}, \qquad
N_{Lv} = v_{SL}\left(\frac{\rho_L}{g\,\sigma}\right)^{1/4}
\qquad\text{(5.36)}
```

**Horizontal flow-pattern map.** The engine uses the revised map published after the 1973 paper,
with straight boundaries and a transition region (Shoham, 2006, Eqs. 3.7 and 3.8; Al-Safran &
Brill, 2017, Section 4.7.1). The original 1973 map (Beggs & Brill, Eqs. 9 and 10) is not used:

```math
L_1 = 316\,\lambda_L^{0.302}, \qquad L_2 = 0.0009252\,\lambda_L^{-2.4684}, \qquad
L_3 = 0.1\,\lambda_L^{-1.4516}, \qquad L_4 = 0.5\,\lambda_L^{-6.738}
\qquad\text{(5.37)}
```

| Pattern      | Condition                                                                                                                  |
| ------------ | -------------------------------------------------------------------------------------------------------------------------- |
| Segregated   | $`\lambda_L < 0.01`$ and $`\mathrm{Fr} < L_1`$, or $`\lambda_L \ge 0.01`$ and $`\mathrm{Fr} < L_2`$                        |
| Transition   | $`\lambda_L \ge 0.01`$ and $`L_2 \le \mathrm{Fr} \le L_3`$                                                                 |
| Intermittent | $`0.01 \le \lambda_L < 0.4`$ and $`L_3 < \mathrm{Fr} \le L_1`$, or $`\lambda_L \ge 0.4`$ and $`L_3 < \mathrm{Fr} \le L_4`$ |
| Distributed  | every other case                                                                                                           |

**Horizontal holdup** of each pattern, limited below by the no-slip holdup:

```math
H_L(0) = \max\left(\frac{a\,\lambda_L^{\,b}}{\mathrm{Fr}^{\,c}},\ \lambda_L\right)
\qquad\text{(5.38)}
```

| Pattern      | $`a`$ | $`b`$  | $`c`$  |
| ------------ | ----- | ------ | ------ |
| Segregated   | 0.980 | 0.4846 | 0.0868 |
| Intermittent | 0.845 | 0.5351 | 0.0173 |
| Distributed  | 1.065 | 0.5824 | 0.0609 |

**Inclination correction:**

```math
C = (1 - \lambda_L)\ln\left(d'\,\lambda_L^{\,e}\,N_{Lv}^{\,f'}\,\mathrm{Fr}^{\,g'}\right), \qquad C \ge 0
\qquad\text{(5.39)}
```

| Flow                   | $`d'`$    | $`e`$   | $`f'`$  | $`g'`$  |
| ---------------------- | --------- | ------- | ------- | ------- |
| Uphill, segregated     | 0.011     | −3.768  | 3.539   | −1.614  |
| Uphill, intermittent   | 2.96      | 0.305   | −0.4473 | 0.0978  |
| Uphill, distributed    | $`C = 0`$ |         |         |         |
| Downhill, all patterns | 4.70      | −0.3692 | 0.1244  | −0.5056 |

$`C`$ is set to zero when it is negative or not finite. With $`\theta = 0`$ counted as uphill,

```math
\psi = 1 + C\left[\sin(1.8\theta) - 0.333\sin^3(1.8\theta)\right], \qquad H_L(\theta) = H_L(0)\,\psi
\qquad\text{(5.40)}
```

**Transition pattern**, interpolated between segregated and intermittent:

```math
H_L = w\,H_{L,\mathrm{seg}} + (1 - w)\,H_{L,\mathrm{int}}, \qquad w = \frac{L_3 - \mathrm{Fr}}{L_3 - L_2}
\qquad\text{(5.41)}
```

**Payne et al. (1979) correction**, optional (`payne` = true). The factors 0.924 and 0.685 are
quoted by Al-Safran & Brill (2017, p. 59) and attributed to Payne et al. (1979); they do not
appear in the text, tables or figures of the 1979 JPT paper (Section 13):

```math
H_L \leftarrow
\begin{cases}
0.924\,H_L & \theta > 0 \\
0.685\,H_L & \theta < 0 \\
H_L & \theta = 0
\end{cases}
\qquad\text{(5.42)}
```

The result is then limited to $`[\lambda_L,\ 1]`$ for uphill and horizontal flow and to
$`[10^{-3},\ 1]`$ for downhill flow.

**Friction.** The no-slip Darcy factor is computed from Eq. (4.3) with the no-slip properties
of Eq. (5.2) and the wall roughness (Payne et al. recommend the rough-pipe factor; the original
Beggs & Brill paper used the smooth-pipe factor):

```math
f_n = f\!\left(\frac{\rho_{ns} v_m D}{\mu_{ns}},\ \varepsilon/D\right)
\qquad\text{(5.43)}
```

and is multiplied by the two-phase factor $`e^{S}`$:

```math
y = \frac{\lambda_L}{H_L^2}, \qquad
S =
\begin{cases}
\ln(2.2y - 1.2) & 1 < y < 1.2 \\[6pt]
\dfrac{\ln y}{-0.0523 + 3.182\ln y - 0.8725(\ln y)^2 + 0.01853(\ln y)^4} & \text{otherwise}
\end{cases}
\qquad\text{(5.44)}
```

```math
\left(\frac{dp}{dx}\right)_f = \frac{f_n\,e^{S}\,\rho_{ns}\,v_m^2}{2D}
\qquad\text{(5.45)}
```

$`S`$ is set to zero if it is not finite.

## 6. Steady flow along the line

The purge is computed on the **final flowing state** of the new well: the steady state that the
line reaches once it carries the new well at the chosen rate. The line is marched segment by
segment from the separator, where the pressure is known, back to the wellhead.

### 6.1 Segments and elevation profile

The profile is a list of points $`(s_i, z_i)`$, with $`s`$ the distance along the pipe from the
wellhead and $`z`$ the elevation. The page checks that $`s`$ increases and that
$`\lvert z_{i+1} - z_i\rvert \le s_{i+1} - s_i`$. The line of length $`L = s_{last}`$ is divided
into $`N`$ equal segments (`nSeg`):

```math
\Delta s = \frac{L}{N}, \qquad s_j = j\,\Delta s, \quad j = 0, \dots, N
\qquad\text{(6.1)}
```

When the line has several pipe sections (Section 2.1), the start of each section that does not
fall on a point $`s_j`$ is added to the grid, so that no segment spans two sections: a segment
cut there becomes two shorter ones, and the line has $`N`$ plus that number of segments. Each
segment then has its own length $`\Delta s_j = s_{j+1} - s_j`$ and the diameter, area and
relative roughness of its section, which Sections 6.3 to 6.6 use in place of a single
$`D`$, $`A`$ and $`\varepsilon/D`$. With one section the grid is exactly Eq. (6.1).

The elevation at any distance is interpolated linearly between the profile points:

```math
z(s) = z_{i-1} + \left(z_i - z_{i-1}\right)\frac{s - s_{i-1}}{s_i - s_{i-1}}, \qquad s_{i-1} \le s \le s_i
\qquad\text{(6.2)}
```

and each segment has a constant inclination:

```math
\sin\theta_j = \min\left(\max\left(\frac{z(s_{j+1}) - z(s_j)}{\Delta s},\,-1\right),\,1\right)
\qquad\text{(6.3)}
```

A profile point that falls inside a segment is therefore smoothed over that segment: the
segments, not the profile points, set the resolution of the terrain.

### 6.2 Temperature

By default there is no heat-transfer model: the temperature varies linearly from the wellhead
temperature to the separator temperature and is evaluated at the segment mid-point
$`s_{m,j}`$ (with the advanced heat-transfer option, Section 6.8 replaces Eq. 6.4):

```math
T_j = T_{wh} + \left(T_{sep} - T_{wh}\right)\frac{s_{m,j}}{L}, \qquad s_{m,j} = \tfrac{1}{2}(s_j + s_{j+1})
\qquad\text{(6.4)}
```

### 6.3 Local flowing state

At a pressure $`p`$ in segment $`j`$, the PVT of Section 3 at $`(p, T_j)`$ gives the in-situ
rates:

```math
q_o = Q_o B_o, \qquad q_w = Q_w B_w, \qquad q_g = \max\left(Q_g - Q_o R_s,\,0\right)B_g,
\qquad q_L = q_o + q_w
\qquad\text{(6.5)}
```

Only the free gas, the surface gas less what is dissolved in the oil, flows as gas; with oil
present this is $`Q_o(\mathrm{GOR} - R_s)`$, and the form above also holds with no oil. Oil and water are treated as one
liquid without slip between them; the density is weighted by the in-situ flow fractions and
the viscosity follows Section 3.8:

```math
f_o = \frac{q_o}{q_L}, \qquad \rho_L = f_o\rho_o + (1 - f_o)\rho_w, \qquad \mu_L = \mu_L(w = 1 - f_o)\ \text{(Eqs. 3.31 to 3.33)}
\qquad\text{(6.6)}
```

The superficial velocities follow from Eq. (5.1). Two single-phase cases bypass the closures:

```math
\begin{cases}
v_{SG} < 10^{-9}\ \mathrm{m/s}: & H_L = 1, \quad (dp/dx)_f = f\,\rho_L v_{SL}^2/(2D) \quad\text{(liquid only)} \\[4pt]
v_{SL} < 10^{-12}\ \mathrm{m/s}: & H_L = 0, \quad (dp/dx)_f = f\,\rho_G v_{SG}^2/(2D) \quad\text{(gas only)}
\end{cases}
\qquad\text{(6.7)}
```

Otherwise the selected closure of Section 5 gives $`H_L`$ and $`(dp/dx)_f`$.

### 6.4 Pressure gradient

The steady momentum balance of the mixture, with friction, gravity and the acceleration caused
by the gas expanding as the pressure falls, is

```math
-\frac{dp}{dx} = \left(\frac{dp}{dx}\right)_f + \rho_s\,g\sin\theta + \rho_s\,v_m\frac{dv_m}{dx}
\qquad\text{(6.8)}
```

For an ideal gas at constant temperature, $`v_{SG} \propto 1/p`$, so
$`dv_m/dx \approx -(v_{SG}/p)\,dp/dx`$. Substituting and collecting the $`dp/dx`$ terms gives
the form used by the engine (Beggs & Brill, 1973):

```math
-\frac{dp}{dx} = \frac{\left(dp/dx\right)_f + \rho_s\,g\sin\theta}{1 - E_k}
\qquad\text{(6.9)}
```

```math
E_k = \min\left(\frac{\rho_s\,v_m\,v_{SG}}{p},\ 0.9\right)
\qquad\text{(6.10)}
```

with $`\rho_s`$ the slip mixture density of Eq. (5.3). The cap at 0.9 keeps the gradient finite
near choked (sonic) conditions, where $`E_k \to 1`$; the engine is not meant for that range.
Both the frictional and the gravitational parts are stored multiplied by $`1/(1 - E_k)`$.

### 6.5 March from the separator

The march starts at the separator, $`p_N = p_{sep}`$, and goes upstream, segment by segment.
Calling $`G_j(p)`$ the right-hand side of Eq. (6.9) evaluated in segment $`j`$ at pressure
$`p`$, each step is a predictor-corrector (explicit mid-point rule):

```math
p_{mid} = p_{j+1} + \tfrac{1}{2}\,\Delta s\,G_j(p_{j+1}), \qquad
p_j = p_{j+1} + \Delta s\,G_j(p_{mid})
\qquad\text{(6.11)}
```

Both pressures are limited below by 0.3 bar abs. The flowing state stored for segment $`j`$ is
the one at $`p_{mid}`$. At the end of the march, $`p_0 = P_{in}`$ is the pressure the line needs
at its inlet (downstream of the choke) to carry the rate. Section 10.1 discusses the accuracy.

### 6.6 Integrals along the line

The march also integrates the quantities that set the purge.

**Inventories:**

```math
V_L = \sum_j A_j\,\Delta s_j\,H_{L,j}, \qquad V_G = \sum_j A_j\,\Delta s_j\,(1 - H_{L,j})
\qquad\text{(6.12)}
```

with $`A_j`$ the cross-section of the section of segment $`j`$; the pipe volume is
$`\sum_j A_j\,\Delta s_j`$.

**Mean transit times.** The new liquid crosses each segment at the in-situ liquid velocity of
Eq. (5.4):

```math
t_L = \sum_j \frac{\Delta s}{u_{L,j}}, \qquad
t_G = \sum_j \frac{\Delta s}{u_{G,j}}
\qquad\text{(6.13)}
```

$`\Delta s/u_{L,j} = A\,\Delta s\,H_{L,j}/q_{L,j}`$ is the liquid volume of the segment over the
liquid rate, so $`t_L`$ is the time to displace the liquid inventory. In a segment without free
gas, the gas is dissolved and travels with the liquid: $`u_{G,j}`$ is replaced by
$`u_{L,j}`$.

**Axial dispersion.** The front is spread by turbulent axial dispersion. Taylor (1954) gives
the dispersion coefficient of turbulent pipe flow, here with a user multiplier $`k_D`$
(`dispMult`):

```math
D_{ax} = k_D \cdot 10.1\,\frac{D}{2}\,u_*, \qquad
u_* = v_m\sqrt{\frac{\max(f,\ 0.005)}{8}}, \qquad
f = f\!\left(\frac{\rho_{ns} v_m D}{\mu_L},\ \varepsilon/D\right)
\qquad\text{(6.14)}
```

$`u_*`$ is the friction velocity. The floor on $`f`$ keeps the dispersion physical when the
Reynolds number is very low.

For one segment with constant velocity $`u`$ and dispersion coefficient $`D_{ax}`$, the
residence time of a tracer has mean $`\Delta s/u`$ and, when the Péclet number
$`u\,\Delta s/D_{ax}`$ is large, variance $`2D_{ax}\Delta s/u^3`$. Segments in series add their
means and their variances (independent increments), so the variance of the arrival time at the
line outlet is

```math
\sigma_t^2 = \sum_j \frac{2\,D_{ax,j}\,\Delta s}{u_{L,j}^3}
\qquad\text{(6.15)}
```

with $`u_{L,j}`$ limited below by $`10^{-9}`$ m/s. The cumulative values of $`t_L`$, $`t_G`$
and $`\sigma_t^2`$ at each segment outlet are kept for the animated schematic (Eq. 8.11).

**Pressure drops:**

```math
\Delta p_{fric} = \sum_j \left(\frac{dp}{dx}\right)_{f,j}\frac{\Delta s}{1 - E_{k,j}}, \qquad
\Delta p_{grav} = \sum_j \rho_{s,j}\,g\sin\theta_j\,\frac{\Delta s}{1 - E_{k,j}}
\qquad\text{(6.16)}
```

### 6.7 Separator pressure with no choke

In boundary condition C there is no choke: the line inlet pressure is the wellhead pressure.
The march still starts at the separator (Section 6.5), so the separator pressure is the value
for which the march arrives at the wellhead pressure:

```math
P_{in}(p_{sep}) = p_{wh}
\qquad\text{(6.17)}
```

The rest of the calculation (transport, checks) then uses this separator pressure. Section 10.6
gives the solver.

### 6.8 Heat transfer along the line (advanced option)

With this option the temperature is calculated from the wellhead temperature with the heat
exchanged through the pipe wall, and the separator temperature becomes a result. The wall model
is the steady wall model of ALFAsim (`ES25`, Eqs. 8 to 12): the heat flux through the wall is
the overall coefficient, referred to the inner wall, times the difference between the fluid and
the surroundings.

**Energy balance.** The steady mixture energy equation (`ES25`, Eq. 7), with the enthalpy
$`dh = c_p\,dT`$ and without the kinetic-energy and Joule-Thomson terms, is, along the line:

```math
\dot m\,\bar c_p\,\frac{dT}{ds} = -U\,\pi D\,\left(T - T_{amb}\right) - \dot m\,g\sin\theta
\qquad\text{(6.18)}
```

with $`\dot m`$ the mass flow of the mixture, $`\bar c_p`$ its heat capacity, $`D`$ the internal
diameter of the section, $`T_{amb}`$ the ambient temperature and $`\theta`$ the inclination.

**Overall coefficient.** The resistances of the inner film, of the $`n`$ wall layers (radii
$`r_w = r_0 < r_1 < \dots < r_n`$, conductivities $`k_i`$) and of the outer film add, all
referred to the inner wall:

```math
\frac{1}{U} = \frac{1}{h_i} + \sum_{i=1}^{n}\frac{r_w\,\ln\left(r_i/r_{i-1}\right)}{k_i}
+ \frac{r_w}{r_n}\,\frac{1}{h_{env}}
\qquad\text{(6.19)}
```

The outer coefficient $`h_{env}`$ is an input; $`h_{env} = 0`$ makes the line adiabatic. Only
the conductivity and the thickness of each layer enter the steady calculation; the heat capacity
and density of the materials matter only for transient conduction (`ES25`, Eq. 14) and are shown
for reference. The wall is defined in the Flow tab with the pipe (2.1 Profile): layers from the
inner surface outwards, each a material and a thickness, from a library of flowline materials
(carbon steel, polypropylene) to which the user can add materials
with their conductivity, heat capacity and density.

**Heat capacity of the flow.** From the surface rates (Section 2.2), with the dissolved gas
counted with the gas:

```math
\dot m\,\bar c_p = Q_o\,\rho_{o,sc}\,c_{p,o} + Q_w\,\gamma_w\rho_{w,sc}\,c_{p,w}
+ Q_g\,\gamma_g\rho_{air,sc}\,c_{p,g}, \qquad
c_{p,g} = \frac{\kappa}{\kappa - 1}\,\frac{R}{M_{air}\gamma_g}
\qquad\text{(6.20)}
```

with $`\rho_{o,sc} = 141.5/(131.5 + \mathrm{API})\,\rho_{w,sc}`$, $`c_{p,o}`$ and $`c_{p,w}`$ of
Appendix A, and $`\kappa`$ the gas heat capacity ratio of the choke model.

**Inner film coefficient.** ALFAsim does not give the correlation it uses (`ES25` cites Hasan &
Kabir, 1994, and Bejan, 2004). The code uses Dittus-Boelter (`IN07`, Eq. 8.60) on the no-slip
mixture of the segment:

```math
\mathrm{Nu} = 0.023\,\mathrm{Re}^{0.8}\mathrm{Pr}^{n}, \qquad
\mathrm{Re} = \frac{\rho_{ns} v_m D}{\mu_{ns}}, \quad \mathrm{Pr} = \frac{\bar c_p\,\mu_{ns}}{k_{ns}},
\qquad h_i = \frac{\mathrm{Nu}\,k_{ns}}{D}
\qquad\text{(6.21)}
```

with $`n = 0.3`$ when the fluid is cooled and 0.4 when it is heated. Below Re = 2300 the
laminar value Nu = 3.66 (`IN07`, Eq. 8.55) is used, with a linear blend to Dittus-Boelter at
Re = 10 000. The no-slip properties weight the liquid and gas by $`\lambda_L`$:
$`\mu_{ns} = \lambda_L\mu_L + (1 - \lambda_L)\mu_G`$ and
$`k_{ns} = \lambda_L k_L + (1 - \lambda_L) k_G`$, with $`k_L`$ weighted by the oil and water
flow fractions, $`k_o = 0.1385 + 5\times10^{-5}\,T[°\mathrm{C}]`$ W/(m·K) (`ES25`, Eq. 132),
$`k_w = 0.613`$ W/(m·K) (`IN07`, Table A.6, 300 K) and $`k_G = 0.03`$ W/(m·K).

**Solution over a segment.** With $`U`$, $`\dot m\bar c_p`$ and the inclination constant in
segment $`j`$, Eq. (6.18) has the exact solution

```math
T(s_j + x) = T_{amb}^{*} + \left(T(s_j) - T_{amb}^{*}\right)e^{-\beta x}, \qquad
\beta = \frac{U\,\pi D}{\dot m\,\bar c_p}, \qquad
T_{amb}^{*} = T_{amb} - \frac{g\sin\theta}{\bar c_p\,\beta}
\qquad\text{(6.22)}
```

(with $`\beta = 0`$, $`T`$ falls only by $`g\sin\theta\,x/\bar c_p`$). It is marched from the
wellhead temperature to the separator; the temperature at the mid-point of each segment replaces
Eq. (6.4) and the temperature at the end is the separator temperature.

**Coupling with the pressure march.** The film coefficient and the PVT depend on the pressure,
which is marched from the separator, while the temperature is marched from the wellhead. The
line is therefore marched once with the linear profile, the temperature is calculated with that
flow, and the line is marched again with this temperature. Each run costs one more march.

## 7. Wellhead choke

The choke links the wellhead pressure $`p_1`$ (upstream) to the line inlet pressure $`p_2`$
(downstream). Its role in Purge Lab is twofold: with the rate as input, it gives the bean that
passes that rate; with the bean as input, it sets the rate (Section 7.6). The stream composition
(BSW, GOR) is fixed, so only the magnitude of the rate changes. Rates are expressed as the
controlled surface rate: Sm³/d of oil in oil mode, of liquid in liquid mode, of gas in gas mode.

### 7.1 Upstream state

The stream is evaluated upstream of the choke, at $`p_1`$ and the wellhead temperature, for
1 Sm³/d of the controlled rate (surface rates from Eq. 2.4, 2.5 or 2.7). With
$`\rho_{g,sc} = 1.2232\,\gamma_g`$:

```math
\dot m_o = Q_o\left(\gamma_o\rho_{w,sc} + R_s\,\rho_{g,sc}\right), \qquad
\dot m_w = Q_w\,\gamma_w\,\rho_{w,sc}, \qquad
\dot m_g = \max\left[Q_o(\mathrm{GOR} - R_s),\,0\right]\rho_{g,sc}, \qquad
\dot m_1 = \dot m_o + \dot m_w + \dot m_g
\qquad\text{(7.1)}
```

$`\dot m_1`$ is the mass flow per Sm³/d of controlled rate. The gas quality (free-gas mass
fraction) is

```math
x_1 = \frac{\dot m_g}{\dot m_1}
\qquad\text{(7.2)}
```

The liquid density and heat capacity are

```math
\rho_L = \frac{\dot m_o + \dot m_w}{Q_o B_o + Q_w B_w}
\qquad\text{(7.3)}
```

```math
c_L = \frac{\dot m_o\,c_o + \dot m_w\,c_w}{\dot m_o + \dot m_w}, \qquad
c_o = 2000\ \mathrm{J/(kg\,K)}, \quad c_w = 4180\ \mathrm{J/(kg\,K)}
\qquad\text{(7.4)}
```

and $`\rho_{G1}`$ is the gas density of Eq. (3.19) at $`p_1`$.

### 7.2 Sachdeva et al. (1986)

A mechanistic model of the two-phase flow through a nozzle: homogeneous flow (no slip in the
throat), polytropic expansion of the gas, incompressible liquid.

**Polytropic exponent.** With the gas heat capacities from the ideal-gas relations
($`R_u`$ = 8314.462 J/(kmol·K), $`M_g = 28.97\,\gamma_g`$ kg/kmol, $`k = c_p/c_v`$ an input):

```math
c_v = \frac{R_u}{M_g\,(k - 1)}, \qquad c_p - c_v = (k - 1)\,c_v
\qquad\text{(7.5)}
```

```math
n = 1 + \frac{x_1\,(c_p - c_v)}{x_1\,c_v + (1 - x_1)\,c_L}
\qquad\text{(7.6)}
```

**Critical pressure ratio.** The flow is critical (it does not depend on $`p_2`$) when
$`y = p_2/p_1 \le y_c`$, with $`y_c`$ the solution of

```math
y_c = \left[\frac{\dfrac{k}{k-1} + \dfrac{(1 - x_1)\,v_L\,(1 - y_c)}{x_1\,v_{G1}}}
{\dfrac{k}{k-1} + \dfrac{n}{2} + \dfrac{n\,(1 - x_1)\,v_L}{x_1\,v_{G2}}
+ \dfrac{n}{2}\left(\dfrac{(1 - x_1)\,v_L}{x_1\,v_{G2}}\right)^2}\right]^{\frac{k}{k-1}},
\qquad v_{G2} = v_{G1}\,y_c^{-1/k}
\qquad\text{(7.7)}
```

where $`v_L = 1/\rho_L`$ and $`v_{G1} = 1/\rho_{G1}`$ are specific volumes. For a pure gas
($`x_1 = 1`$, $`n = k`$) Eq. (7.7) reduces to the isentropic ratio
$`(2/(k+1))^{k/(k-1)}`$. Without free gas ($`x_1 \le 10^{-9}`$) the flow never chokes and the
engine sets $`y_c = 0`$. Eq. (7.7) is implicit in $`y_c`$; Section 10.5 gives the solution
method.

**Mass flux through the throat.** At the pressure ratio $`y`$, the gas density in the throat
and the homogeneous mixture density are

```math
\rho_{G2} = \rho_{G1}\,y^{1/k}, \qquad
\frac{1}{\rho_{m2}} = \frac{x_1}{\rho_{G2}} + \frac{1 - x_1}{\rho_L}
\qquad\text{(7.8)}
```

and the ideal mass flux is

```math
G_2 = \rho_{m2}\sqrt{2\,p_1\left[\frac{(1 - x_1)(1 - y)}{\rho_L}
+ \frac{x_1\,k}{k - 1}\left(\frac{1}{\rho_{G1}} - \frac{y}{\rho_{G2}}\right)\right]}
\qquad\text{(7.9)}
```

Liquid only ($`x_1 = 0`$) gives the orifice equation $`\sqrt{2\rho_L\Delta p}`$; gas only gives
the isentropic nozzle.

**Rate.** The bean diameter is $`d_b = (S/64)\times0.0254`$ m, with $`S`$ in 64ths of an inch,
and $`A_b = \pi d_b^2/4`$. In critical flow the flux is evaluated at $`y_c`$:

```math
\dot m = C_d\,A_b\,G_2\!\left(\max(y,\ y_c)\right), \qquad q = \frac{\dot m}{\dot m_1}\ \ [\mathrm{Sm^3/d}]
\qquad\text{(7.10)}
```

The bean can be entered and shown in 64ths, 96ths or 48ths of an inch; it is converted to
64ths, $`S = 64\,S_n/n`$ with $`n`$ = 96 or 48, before the choke equations (Sections 7.2 to 7.5).

$`C_d`$ is the discharge coefficient (default 0.75). No flow if $`p_2 \ge p_1`$ or
$`S \le 0`$.

### 7.3 Gilbert (1954)

An empirical field correlation for critical flow, in field units, with the wellhead pressure in
psig as in the classic form (Al-Safran & Brill, 2017, Eq. 6.17 and Table 6.1, give the same
correlation in SI units):

```math
q_{L}\,[\mathrm{STB/d}] = \frac{p_1\,[\mathrm{psig}]\;S^{1.89}}{435\,R^{0.546}}
\qquad\text{(7.11)}
```

with $`S`$ in 64ths of an inch and $`R`$ the gas-liquid ratio in Mscf/STB,
$`R = \max\left(5.6146\,Q_g/Q_L/1000,\ 10^{-3}\right)`$, and $`p_1 = p_{\mathrm{psia}} - 14.696`$.
With a calibration multiplier $`K_G`$ (default 1), the controlled rate is

```math
q = \frac{K_G\,q_L \times 0.158987/86400}{Q_{L,1}}\ \ [\mathrm{Sm^3/d}]
\qquad\text{(7.12)}
```

where $`Q_{L,1}`$ is the liquid rate (Sm³/s) per Sm³/d of controlled rate. Gilbert's
correlation is valid in critical flow only; the engine flags the operating point as critical
when $`y \le 0.588`$, and the page warns otherwise.

### 7.4 Bean for a given rate

The rate is proportional to the bean area in the Sachdeva model ($`y_c`$ does not depend on the
bean) and to $`S^{1.89}`$ in Gilbert's. With $`q_{(1)}`$ the rate through a 1/64 in bean at the
same pressures:

```math
S = \left(\frac{q}{q_{(1)}}\right)^{1/m}, \qquad m = 2\ \text{(Sachdeva)}, \quad m = 1.89\ \text{(Gilbert)}
\qquad\text{(7.13)}
```

### 7.5 Calibration from a well test

The rate is proportional to the coefficient ($`C_d`$ or $`K_G`$). From one measured point
(bean, wellhead pressure, line pressure, rate, and optionally temperature), the calibrated
coefficient is the measured rate over the rate computed with a coefficient of 1:

```math
C = \frac{q_{meas}}{q\left(S_{meas},\ p_{1,meas},\ p_{2,meas};\ C = 1\right)}
\qquad\text{(7.14)}
```

### 7.6 Rate set by the bean

With a **measured** line pressure, Eq. (7.10) or (7.12) gives the rate directly. With the line
pressure **calculated**, the choke and the line must agree: the rate through the choke, with the
line inlet pressure that the line needs for that same rate (Section 6.5), must equal the rate
itself:

```math
g(q) = q_{choke}\left(p_{wh},\ P_{in}(q)\right) - q = 0
\qquad\text{(7.15)}
```

Each evaluation of $`g`$ is a full march of the line. Section 10.6 gives the bracketing and the
solver.

## 8. Transport of the new fluid and purge criteria

At $`t = 0`$ the new well is aligned to the separator. The line is assumed to reach its new
flowing state at once (Section 11), and the new fluid then goes through two stages in series:
the line and the separator. Each stream is described by the share $`c`$ of new fluid it carries.

### 8.1 Line outlet

**Liquid.** The new liquid arrives after the mean transit time $`t_L`$ (Eq. 6.13), spread by
dispersion with standard deviation $`\sigma_t`$ (Eq. 6.15). The share of new liquid at the line
outlet is the cumulative normal distribution:

```math
c_{L,out}(t) = \Phi\!\left(\frac{t - t_L}{\sigma_t}\right), \qquad
\Phi(z) = \tfrac{1}{2}\left[1 + \mathrm{erf}\!\left(\frac{z}{\sqrt 2}\right)\right]
\qquad\text{(8.1)}
```

and a step at $`t_L`$ when $`\sigma_t = 0`$. A dry gas well (Eq. 2.7 with no liquid) has no
liquid front: the engine sets $`t_L = \sigma_t = 0`$, so the liquid stream counts as purged from
the start and the gas sets the purge time.

**Gas.** The gas front is sharp (no dispersion):

```math
c_{G,out}(t) = \begin{cases} 0 & t < t_G \\ 1 & t \ge t_G \end{cases}
\qquad\text{(8.2)}
```

### 8.2 Separator washout

The separator holds a liquid volume $`V_{sep,L}`$ and a gas volume $`V_{sep,G}`$ (inputs). Its
residence times are computed with the in-situ rates of the last segment of the line, at the
separator end:

```math
\tau_{SL} = \frac{V_{sep,L}}{q_{L,sep}}, \qquad \tau_{SG} = \frac{V_{sep,G}}{q_{g,sep}}
\qquad\text{(8.3)}
```

Each phase is modelled as $`N`$ well-mixed stages in series (tanks-in-series model,
Levenspiel, 1999), each with residence time $`\tau/N`$. $`N = 1`$ is a fully mixed vessel; a
large $`N`$ tends to plug flow. For stage $`k`$ of either phase:

```math
\frac{dc_k}{dt} = \frac{c_{k-1} - c_k}{\tau/N}, \qquad k = 1, \dots, N, \qquad c_0 = c_{out}(t)
\qquad\text{(8.4)}
```

If the inlet $`c_{k-1}`$ is held constant over a time step $`\Delta t`$, Eq. (8.4) has the
exact solution used by the engine:

```math
c_k^{\,n+1} = c_k^{\,n} + \left(c_{k-1}^{\,n+1} - c_k^{\,n}\right)\left(1 - e^{-N\Delta t/\tau}\right)
\qquad\text{(8.5)}
```

The stages are updated in order, $`k = 1`$ to $`N`$, so each stage uses the value its
upstream stage has just reached. The share of new fluid leaving the separator is
$`c_{L,sep} = c_N`$ for the liquid and $`c_{G,sep}`$ likewise for the gas. When a residence time
is zero (no volume or no rate), the stage passes its inlet through unchanged.

### 8.3 Purge time by the share of new fluid

With the threshold $`c^{*}`$ (default 95 %), the purge times of liquid and gas are the first
times their separator outlets reach the threshold:

```math
t^{*}_L = \min\left\{t : c_{L,sep}(t) \ge c^{*}\right\}, \qquad
t^{*}_G = \min\left\{t : c_{G,sep}(t) \ge c^{*}\right\}
\qquad\text{(8.6)}
```

and the purge ends when both phases are purged:

```math
t_{purge} = \max\left(t^{*}_L,\ t^{*}_G\right)
\qquad\text{(8.7)}
```

The phase with the larger time is reported as the one that limits the purge. The time at which
the line outlet alone reaches the threshold is also reported.

The threshold goes from 1 to 99.9 %. Above about 90 % it measures the purge; at 50 % it gives
the arrival of the middle of the front, and at a few percent the first arrival of new fluid
(breakthrough).

### 8.4 Purge time by stable meter readings

The second criterion (`purgeCrit = "stab"`) follows what an operator sees: the purge ends when
the BSW and the GOR measured at the separator stay within a tolerance of the new well's values.
Each separator outlet carries a blend of the previous well's fluid (share $`1 - c`$) and the new
well's (share $`c`$). The previous fluid is weighted at the same liquid rate as the new one.

With the new well's values $`\mathrm{BSW}_{new} = Q_w/(Q_o + Q_w)`$ and
$`\mathrm{GOR}_{new}`$ (Eq. 2.6), and the previous fluid's $`\mathrm{BSW}_{old}`$ and
$`\mathrm{GOR}_{old}`$ (inputs, as fractions):

```math
\mathrm{BSW}(t) = c_{L,sep}\,\mathrm{BSW}_{new} + \left(1 - c_{L,sep}\right)\mathrm{BSW}_{old}
\qquad\text{(8.8)}
```

```math
\mathrm{GOR}(t) = \frac{c_{G,sep}\,\mathrm{GOR}_{new}\,(1 - \mathrm{BSW}_{new})
+ \left(1 - c_{G,sep}\right)\mathrm{GOR}_{old}\,(1 - \mathrm{BSW}_{old})}
{c_{L,sep}\,(1 - \mathrm{BSW}_{new}) + \left(1 - c_{L,sep}\right)(1 - \mathrm{BSW}_{old})}
\qquad\text{(8.9)}
```

The numerator of Eq. (8.9) is the gas rate per unit of liquid rate (gas of each fluid in
proportion to its share in the gas outlet), and the denominator the oil rate per unit of liquid
rate (oil of each fluid in proportion to its share in the liquid outlet).

A reading is out of tolerance when

```math
\left\lvert\mathrm{BSW}(t) - \mathrm{BSW}_{new}\right\rvert > \Delta_{BSW}
\quad\text{or}\quad
\left\lvert\mathrm{GOR}(t) - \mathrm{GOR}_{new}\right\rvert > \Delta_{GOR}\,\mathrm{GOR}_{new}
\qquad\text{(8.10)}
```

with $`\Delta_{BSW}`$ in percentage points (default 2) and $`\Delta_{GOR}`$ a fraction of the
new GOR (default 5 %). The purge time $`t_{stab}`$ is the first time after which no reading is
out of tolerance: the time grid point that follows the last out-of-tolerance point.

### 8.5 New fluid along the line (animated schematic)

For the schematic only, the share of new liquid in segment $`j`$ uses the cumulative transit
time to the centre of the segment and the cumulative variance at its outlet:

```math
c_j(t) = \Phi\!\left(\frac{t - \tau_j}{\sigma_j}\right), \qquad
\tau_j = t_{L,j}^{cum} - \frac{\Delta s}{2\,u_{L,j}}, \qquad \sigma_j = \sqrt{\left(\sigma_t^2\right)_j^{cum}}
\qquad\text{(8.11)}
```

## 9. Operational checks

These are evaluated after the main calculation and shown as the check chips.

### 9.1 Hydraulic feasibility

The rate can flow only if the wellhead pressure covers the pressure the line needs at its
inlet. The pressure left for the choke is

```math
\text{feasible} \iff P_{in} \le p_{wh}, \qquad \Delta p_{choke} = p_{wh} - P_{in}
\qquad\text{(9.1)}
```

### 9.2 Maximum rate

The largest rate the line can carry with the choke fully open uses all of the wellhead
pressure:

```math
P_{in}(q_{max}) = p_{wh}
\qquad\text{(9.2)}
```

The rate check shows the rate as a percentage of $`q_{max}`$. Section 10.6 gives the solver.

### 9.3 Liquid loading (gravity-dominated flow)

The operating point is gravity-dominated when a higher rate needs less inlet pressure, that is
when the system curve $`P_{in}(q)`$ falls with $`q`$. The engine checks it with a forward
difference of 5 %:

```math
\text{unstable} \iff P_{in}(1.05\,q) < P_{in}(q)
\qquad\text{(9.3)}
```

On the falling branch of the system curve the gas lifts the liquid more easily at higher rates,
liquid tends to accumulate, and the flow is prone to instability.

### 9.4 Terrain slugging

A screening rule, not a model: slugging is flagged as possible when, after the first downhill
segment ($`\theta < -0.001`$ rad), the line rises more than 2 m above the lowest point reached
so far, in a segment where the mixture velocity is below 3 m/s:

```math
\text{slug risk} \iff \exists\,j:\ z_{j+1} - \min_{i \le j,\ \text{after first descent}} z_{i+1} > 2\ \mathrm{m}
\ \ \text{and}\ \ v_{m,j} < 3\ \mathrm{m/s}
\qquad\text{(9.4)}
```

### 9.5 Measured line pressure against the model

When the line pressure is measured, it is compared with the pressure the line model needs at
the same rate. The difference is flagged as large when

```math
\left\lvert p_{line,meas} - P_{in}\right\rvert > \max\left(0.5\ \mathrm{bar},\ 0.1\,\max(p_{line,meas},\ 1\ \mathrm{barg})\right)
\qquad\text{(9.5)}
```

### 9.6 Stable-readings criterion

With the stable-readings criterion, the page warns when the previous fluid is already within
tolerance of the new one (Eq. 8.10 satisfied at $`c = 0`$), because the meters then cannot show
the purge, and when the readings do not settle within the computed time window.

### 9.7 Model range

The page runs the case with every combination of the 3 holdup models (Section 5) and the 3 PVT
correlations (Section 3) and shows the shortest and longest purge times. The spread is a measure
of the model uncertainty, not of the uncertainty of the inputs.

## 10. Numerical methods

This section explains how each equation of Sections 3 to 9 is solved: the discretization, the
iterative methods with their starting points, brackets, tolerances and iteration limits, and
what happens when a method fails. The figures quoted for the base case (5.5 km flat line,
3.068 in, 45 Sm³/d of oil, 30 % BSW, GOR 80, 12 barg at the wellhead, 4.84 barg at the
separator, flow-pattern model with Standing PVT) were measured on the current code.

### 10.1 Line discretization and the march (Eqs. 6.1 to 6.11)

**Method.** Eq. (6.9) is an ordinary differential equation for $`p(s)`$,
$`dp/ds = -G(s, p)`$, with the boundary condition $`p(L) = p_{sep}`$. Since the boundary
condition is at the outlet, the equation is integrated backwards, from the separator to the
wellhead. This is an initial-value problem in the upstream direction, so no shooting or
iteration on the pressure is needed: one march gives $`P_{in}`$.

Each step of Eq. (6.11) is the explicit mid-point rule, a two-stage Runge-Kutta method:

1. Predictor: evaluate the gradient at the segment outlet pressure $`p_{j+1}`$ and step half a
   segment to estimate the mid-point pressure.
2. Corrector: evaluate the gradient again at that mid-point pressure and take the full step.

The local error of the mid-point rule is $`O(\Delta s^3)`$ and the global error
$`O(\Delta s^2)`$ when $`G`$ is smooth in $`p`$. Each step costs two evaluations of the local
flowing state (PVT plus closure), so a march costs $`2N`$ evaluations.

**What is constant within a segment.** The inclination (Eq. 6.3) and the temperature (Eq. 6.4,
at the mid-point) are constant in each segment; only the pressure changes between predictor
and corrector. The flowing state used for the inventories and transit times (Eqs. 6.12 to
6.16) is the one at the mid-point pressure, which is the mid-point quadrature of those
integrals, also second order.

**Where the method loses its order.** $`G`$ is only piecewise smooth in $`p`$: it has jumps
where the flow pattern changes (Section 5.3), kinks where the friction factor changes branch
(Eq. 4.3), and a kink at the bubble point (Eq. 3.7). A segment that contains such a point is
integrated with a first-order error, proportional to the jump times $`\Delta s`$. The pattern
of each segment is decided at its mid-point, so the position of a pattern change is known only
to within one segment.

**Convergence in practice.** Base case and the hilly preset with different numbers of
segments:

| Segments      | $`\Delta s`$ (base) | $`P_{in}`$ base (barg) | Purge base (h) | $`P_{in}`$ hilly (barg) | Purge hilly (h) |
| ------------- | ------------------- | ---------------------- | -------------- | ----------------------- | --------------- |
| 30            | 184 m               | 8.974                  | 6.279          | 10.010                  | 3.958           |
| 60            | 92 m                | 8.900                  | 6.304          | 9.931                   | 3.954           |
| 120 (default) | 46 m                | 8.900                  | 6.304          | 9.932                   | 3.955           |
| 240           | 23 m                | 8.900                  | 6.304          | 9.912                   | 3.955           |
| 480           | 11 m                | 8.910                  | 6.302          | 9.926                   | 3.954           |
| 960           | 6 m                 | 8.905                  | 6.303          | 9.933                   | 3.952           |
| 1920          | 3 m                 | 8.905                  | 6.303          | 9.935                   | 3.952           |

From 60 segments on, the inlet pressure changes by less than 0.025 bar and the purge time by
less than 0.1 %. The changes do not shrink smoothly with $`\Delta s`$ because they are set by
the segments that sit on a pattern boundary (in the base case, stratified and slug flow
alternate along the line), not by the truncation error of the mid-point rule. The discretization error is
small compared with the spread between models (Section 9.7). To check a specific case, double
the number of pipe segments (Flow tab, Profile) and compare.

**Safeguards.** Pressures are limited below by 0.3 bar abs (Eq. 6.11) and the acceleration
term by $`E_k \le 0.9`$ (Eq. 6.10), so the march always finishes; a case that hits either
limit is outside the range of the model, and the feasibility check (Eq. 9.1) normally reports
it.

### 10.2 Z factor: Newton's method (Eq. 3.17)

**Method.** Eq. (3.17) is solved for the reduced density $`\rho_r`$ by Newton's method with a
forward-difference derivative:

```math
\rho_r^{(i+1)} = \rho_r^{(i)} - \frac{F\left(\rho_r^{(i)}\right)}
{\left[F\left(\rho_r^{(i)} + h\right) - F\left(\rho_r^{(i)}\right)\right]/h},
\qquad h = 10^{-6}\max\left(\rho_r^{(i)},\ 10^{-3}\right)
\qquad\text{(10.1)}
```

| Item             | Value                                                        |
| ---------------- | ------------------------------------------------------------ |
| Starting point   | Ideal gas, $`Z = 1`$: $`\rho_r^{(0)} = 0.27\,p_{pr}/T_{pr}`$ |
| Stopping test    | $`\lvert\rho_r^{(i+1)} - \rho_r^{(i)}\rvert < 10^{-10}`$     |
| Iteration limit  | 50                                                           |
| Positivity guard | if $`\rho_r \le 0`$, it is reset to $`10^{-6}`$              |
| Result           | $`Z = 0.27\,p_{pr}/(\rho_r T_{pr})`$                         |

**Behaviour.** Starting from the ideal gas picks the gas-like root of the equation of state.
The relative step $`h`$ keeps the derivative error near $`10^{-6}`$, so the convergence is
practically quadratic: in the base case the Z factor is evaluated 482 times per run and every
evaluation converged in 4 iterations. As a check, $`Z(p_{pr} = 2,\ T_{pr} = 1.5)`$ = 0.8215,
in agreement with the Standing-Katz chart (about 0.82). There is no failure flag: if the limit
of 50 iterations were reached, the last iterate would be used. The correlation is fitted for
$`0.2 \le p_{pr} < 30`$ and $`1.0 < T_{pr} \le 3.0`$; outside that range the result is an
extrapolation.

### 10.3 Stratified level and annular film: scan and bisection (Eqs. 5.13 and 5.24)

Both momentum balances are scalar equations in one unknown with possibly several roots. They
are solved in two phases: a scan that finds the first sign change, then bisection.

**Stratified level, Eq. (5.13).**

| Item            | Value                                                                 |
| --------------- | --------------------------------------------------------------------- |
| Search interval | $`\tilde h \in [0.001,\ 0.998]`$                                      |
| Scan            | 80 equal steps ($`\Delta\tilde h \approx 0.0125`$) from the bottom up |
| Bracket         | first step where $`F`$ goes from negative to zero or positive         |
| Refinement      | 50 bisection steps                                                    |
| Final width     | $`0.0125/2^{50} \approx 10^{-17}`$, below double precision            |
| No bracket      | `null`: stratified flow is not possible, the next pattern is tested   |

At a thin layer the liquid wall shear dominates and $`F < 0`$; the first upward crossing is the
smallest root, the thinnest layer. In upward inclined flow Eq. (5.13) can have three roots; the
middle one is structurally unstable, and the engine takes the smallest as the operating
solution.

**Annular film, Eq. (5.24).**

| Item            | Value                                                         |
| --------------- | ------------------------------------------------------------- |
| Search interval | $`\delta \in [10^{-6}D,\ 0.25D]`$                             |
| Scan            | 60 equal steps                                                |
| Bracket         | first step where $`F`$ goes from negative to zero or positive |
| Refinement      | 50 bisection steps                                            |
| No bracket      | `null`: annular flow is not possible, slug flow is used       |

The upper end $`\delta = D/4`$ corresponds to $`H_L = 0.75`$, well above the blockage limit of
0.24 (Eq. 5.28), so every film that could be accepted lies inside the search interval.

**Why scan and bisection.** Bisection cannot diverge and its error halves at each step, which
matters because the functions are evaluated thousands of times per run with no chance to
inspect them. The scan finds the smallest root, which a Newton iteration from an arbitrary
start would not guarantee.

**Known limits.** Two roots closer than one scan step can be missed, as can a root where $`F`$
touches zero without changing sign. Both are rare and lead to the next pattern being tested.
Bisection converges to a sign change, not necessarily to a root: if $`F`$ had a jump, the method
would stop on the jump. This is why the friction factor is made continuous (Eq. 4.3).

### 10.4 Explicit closures and their limits

The dispersed-bubble (Eq. 5.20), slug (Eqs. 5.29 to 5.33), drift-flux (Eqs. 5.34 and 5.35) and
Beggs & Brill (Eqs. 5.36 to 5.45) closures are explicit: no iteration. Their limits keep the
results physical:

| Quantity                                 | Limit                                                | Where           |
| ---------------------------------------- | ---------------------------------------------------- | --------------- |
| $`\alpha_G`$ in slug and drift-flux      | $`[0,\ 0.999]`$                                      | Eqs. 5.32, 5.34 |
| Drift-flux denominator $`C_0 v_m + v_d`$ | $`\ge 10^{-6}`$ m/s                                  | Eq. 5.34        |
| Slug denominator $`v_t`$                 | $`\ge 10^{-9}`$ m/s                                  | Eq. 5.32        |
| Beggs & Brill $`H_L(0)`$                 | $`\ge \lambda_L`$                                    | Eq. 5.38        |
| Beggs & Brill $`C`$                      | $`\ge 0`$, 0 if not finite                           | Eq. 5.39        |
| Beggs & Brill $`H_L`$                    | $`[\lambda_L, 1]`$ uphill, $`[10^{-3}, 1]`$ downhill | after Eq. 5.42  |
| Beggs & Brill $`S`$                      | 0 if not finite                                      | Eq. 5.44        |
| Stratified stability                     | $`S_i \ge 10^{-9}`$ m in Eq. 5.14                    | Eq. 5.14        |

### 10.5 Critical pressure ratio of the choke: damped fixed point (Eq. 7.7)

Eq. (7.7) has the form $`y = \Phi(y)`$. It is solved by damped successive substitution:

```math
y^{(i+1)} = \tfrac{1}{2}\left[y^{(i)} + \Phi\left(y^{(i)}\right)\right]
\qquad\text{(10.2)}
```

| Item            | Value                                                                          |
| --------------- | ------------------------------------------------------------------------------ |
| Starting point  | $`y^{(0)} = 0.5`$                                                              |
| Stopping test   | $`\lvert\Phi(y^{(i)}) - y^{(i)}\rvert < 10^{-10}`$ (the last $`\Phi`$ is kept) |
| Iteration limit | 200                                                                            |

The damping keeps the iteration from oscillating; the fixed point is the same as that of the
undamped equation. Convergence is linear: in the base case it takes 23 iterations. Checked
against the pure-gas limit: with $`x_1 = 1`$ and $`n = k = 1.26`$ the method returns 0.553062,
equal to $`(2/(k+1))^{k/(k-1)}`$ to six decimals.

### 10.6 Rate solvers: Illinois false position on log q (Eqs. 6.17, 7.15 and 9.2)

The maximum rate and the rate set by the bean are roots of a scalar function of the rate,
$`f(q) = 0`$, where each evaluation of $`f`$ is a full march of the line (Section 10.1).
Evaluations are expensive and $`f`$ has no derivative available, so a bracketing secant-type
method is used.

**Variable.** The unknown is $`\ell = \ln q`$. Rates span several orders of magnitude (the
brackets go from $`10^{-3}`$ to $`10^{6}`$ Sm³/d), the system curves are closer to linear in
$`\ln q`$ than in $`q`$, and a tolerance on $`\ell`$ is a relative tolerance on $`q`$.

**Illinois method** (Dowell & Jarratt, 1971). From a bracket $`[\ell_a, \ell_b]`$ with
$`f_a f_b < 0`$:

```math
\ell_c = \frac{\ell_a f_b - \ell_b f_a}{f_b - f_a}, \qquad f_c = f\left(e^{\ell_c}\right)
\qquad\text{(10.3)}
```

- if $`f_c f_b < 0`$, the root is between $`b`$ and $`c`$: $`(\ell_a, f_a) \leftarrow (\ell_b, f_b)`$;
- otherwise the end $`a`$ is kept and its function value is halved, $`f_a \leftarrow f_a/2`$
  (the Illinois modification, which prevents one end from staying fixed as in plain false
  position);
- then $`(\ell_b, f_b) \leftarrow (\ell_c, f_c)`$.

| Item             | Value                                                                             |
| ---------------- | --------------------------------------------------------------------------------- |
| Stopping test    | $`\lvert\ell_b - \ell_a\rvert < 2\times10^{-6}`$ (2 ppm in $`q`$), or $`f_c = 0`$ |
| Iteration limit  | 80                                                                                |
| Efficiency index | 1.442 per function evaluation (Dowell & Jarratt, 1971, p. 170)                    |
| Result           | the last evaluated $`q = e^{\ell_c}`$                                             |

**Maximum rate, Eq. (9.2).** $`f(q) = P_{in}(q) - p_{wh}`$.

1. Evaluate $`f`$ at a trickle, $`q = 0.01`$ Sm³/d. If $`f > 0`$, even a trickle needs more
   than the wellhead pressure (typically the hydrostatic head of a liquid-filled line): no
   maximum rate.
2. Start the upper end at 1 Sm³/d and multiply it by 4 until $`f \ge 0`$ or $`q \ge 10^6`$
   Sm³/d ($`10^9`$ Sm³/d for a gas rate). If $`f`$ is still negative, no maximum is reported.
3. Apply the Illinois method on the last bracket.

Base case: 11 marches in all (5 to build the bracket, 6 Illinois iterations), about 0.1 s,
$`q_{max}`$ = 58.27 Sm³/d, with $`P_{in}(q_{max}) - p_{wh}`$ below 0.01 Pa.

**Rate set by the bean, Eq. (7.15).** $`g(q) = q_{choke}(p_{wh}, P_{in}(q)) - q`$.

1. Lower end $`a = 10^{-3}`$ Sm³/d. The choke must pass more than this trickle: $`g(a) > 0`$,
   otherwise there is no flow.
2. Upper end $`b = q_{choke}(p_{wh}, P_{in}(a))`$. On the rising branch of the system curve,
   $`P_{in}`$ grows with $`q`$ and the choke passes less as $`P_{in}`$ grows, so $`b`$ is an upper
   bound of the root. As a safeguard, $`b`$ is doubled (up to 20 times) while $`g(b) > 0`$.
3. Apply the Illinois method.

In critical flow the choke rate does not depend on $`P_{in}`$, so $`g(b) = 0`$ exactly and the
upper end is already the answer: the base case with a 24/64 in bean solves in 6 marches and
0 Illinois iterations. In subcritical flow the Illinois iterations follow.

**Separator pressure with no choke, Eq. (6.17).** $`f(p) = P_{in}(p) - p_{wh}`$, with $`p`$
the absolute separator pressure (positive, so the same Illinois method on $`\ln p`$ applies).

1. Lower end: atmospheric pressure (0 barg). If $`f > 0`$ there, the wellhead pressure cannot
   push the rate through the line even into a separator at atmospheric pressure: no flow.
2. Upper end: $`p_{wh}`$ (at least 2 bar abs), doubled (up to 20 times) while $`f < 0`$. A
   downhill line can deliver more pressure than it receives, so the root can be above
   $`p_{wh}`$.
3. Apply the Illinois method.

Base case at 12 barg wellhead: $`p_{sep}`$ = 8.32 barg, and a march from it reaches the wellhead
within 0.01 Pa.

**Known limits.** The solvers find one root. If the system curve $`P_{in}(q)`$ is not
monotonic (Section 9.3), $`f`$ can have several roots: the maximum-rate search returns the root
in the first bracket where $`f`$ changes sign while the upper end grows, and step 1 can report
no maximum even if a higher rate could flow (gas lifting the liquid on the falling branch).

### 10.7 Transport: time grid and integration (Eqs. 8.1 to 8.10)

**Time window and grid.** The window is chosen so that every front and every washout is over
before its end:

```math
t_{end} = 1.25\,\max\left(t_L + 6\sigma_t + (3 + 3N)\,\tau_{SL},\ \ t_G + (3 + 3N)\,\tau_{SG},\ \ 60\ \mathrm{s}\right),
\qquad \Delta t = \frac{t_{end}}{1500}
\qquad\text{(10.4)}
```

which gives 1501 points, $`t_i = i\,\Delta t`$. In the base case $`t_{end}`$ = 10.8 h and
$`\Delta t`$ = 26 s. For one stage, the liquid leaving the separator after the window has seen
at least $`7.5\,\tau_{SL}`$ of new inlet, so it carries more than $`1 - e^{-7.5}`$ = 99.94 % of
new fluid: any threshold up to 99.9 % is reached inside the window.

**Line outlet.** Eqs. (8.1) and (8.2) are evaluated exactly at each grid point; nothing is
integrated in the line.

**Separator.** Eq. (8.5) is the exact solution of Eq. (8.4) for an inlet held constant over the
step, so the update is unconditionally stable (the factor $`1 - e^{-N\Delta t/\tau}`$ is between
0 and 1 for any $`\Delta t`$) and introduces no numerical diffusion. The only error comes from
holding the inlet constant over the step (and from using the value the upstream stage reaches
at the end of the step), which is first order in $`\Delta t`$.

**Threshold times.** Eqs. (8.6) and (8.10) take the first grid point at or past the threshold,
without interpolation, so these times are over-estimated by at most $`\Delta t`$.

**Convergence.** Base case, purge time against the number of time steps (the code uses 1500):

| Time steps       | 375    | 750    | 1500   | 3000   | 6000   | 24000  |
| ---------------- | ------ | ------ | ------ | ------ | ------ | ------ |
| One stage (h)    | 6.3036 | 6.3036 | 6.3036 | 6.2999 | 6.3017 | 6.3013 |
| Three stages (h) | 5.6220 | 5.6220 | 5.6329 | 5.6384 | 5.6411 | 5.6431 |

With 1500 steps the purge time is within 0.01 h (36 s) of the finest grid, of the order of
$`\Delta t`$, as expected.

**Fallback.** If a threshold were not reached inside the window, the code would take 0 for that
phase in Eq. (8.7). By construction of Eq. (10.4) this does not happen for thresholds up to
99.9 %, the upper limit stated by the page.

### 10.8 Special functions

The cumulative normal distribution of Eq. (8.1) uses the error function of Abramowitz & Stegun
(1964), formula 7.1.26, with absolute error below $`1.5\times10^{-7}`$:

```math
\mathrm{erf}(x) \approx \operatorname{sign}(x)\left[1 - \left(a_1 t + a_2 t^2 + a_3 t^3 + a_4 t^4 + a_5 t^5\right)e^{-x^2}\right],
\qquad t = \frac{1}{1 + 0.3275911\,\lvert x\rvert}
\qquad\text{(10.5)}
```

with $`a_1`$ = 0.254829592, $`a_2`$ = −0.284496736, $`a_3`$ = 1.421413741,
$`a_4`$ = −1.453152027 and $`a_5`$ = 1.061405429.

### 10.9 Cost of one calculation

| Calculation                         | Marches of the line                                 | Base case   |
| ----------------------------------- | --------------------------------------------------- | ----------- |
| One run, rate given                 | 2 (the case and the liquid-loading check at 1.05 q) | 24 ms       |
| Rate set by the bean, critical flow | 4 more (bracket)                                    | 38 ms       |
| Maximum rate                        | about 10                                            | 0.1 s       |
| Model range                         | 9 runs                                              | about 0.2 s |
| Sensitivity sweep                   | 1 run per point                                     |             |

Times measured in Node.js on a laptop; a browser is similar. Everything is deterministic: the
same inputs always give the same results.

### 10.10 Summary of tolerances and limits

| Method                             | Equation        | Tolerance                       | Iteration limit |
| ---------------------------------- | --------------- | ------------------------------- | --------------- |
| Newton, Z factor                   | 3.17            | $`10^{-10}`$ on $`\rho_r`$      | 50              |
| Scan + bisection, stratified level | 5.13            | 80 scan steps + 50 bisections   | fixed           |
| Scan + bisection, annular film     | 5.24            | 60 scan steps + 50 bisections   | fixed           |
| Mid-point march                    | 6.11            | $`N`$ segments (default 120)    | fixed           |
| Damped fixed point, $`y_c`$        | 7.7             | $`10^{-10}`$                    | 200             |
| Illinois on $`\ln q`$              | 6.17, 7.15, 9.2 | $`2\times10^{-6}`$ on $`\ln q`$ | 80              |
| Tanks in series                    | 8.5             | $`\Delta t = t_{end}/1500`$     | fixed           |
| Error function                     | 8.1             | $`1.5\times10^{-7}`$            | –               |

## 11. Assumptions and limitations

**Steady state after alignment.** The purge is computed on the final steady flowing state of
the new well. The real line goes through a transient after the alignment: the old fluid is
pushed out, the holdup changes from the old well's to the new well's, and the pressures settle.
A transient multiphase simulator (OLGA, ALFAsim; Bendiksen et al., 1991; Taitel, Shoham & Brill, 1989) is needed when that transient matters, for example when the two wells have very
different rates or gas-liquid ratios.

**Front transport.** The new liquid displaces the old as a front moving at the mean liquid
velocity, spread only by turbulent axial dispersion (Taylor, 1954). Liquid hold-back in low
points, terrain slugging and slip between oil and water are not modelled; terrain slugging is
only screened for (Eq. 9.4). The gas front is sharp.

**Separator.** Each phase is well-mixed stages in series with fixed volumes; level control,
separator efficiency and carry-over are not modelled.

**Gas wells.** The condensate is a light black oil: the oil correlations are used outside the
black-oil range they were fitted to, and retrograde condensation in the line is not modelled
(the liquid comes from the surface GLR and the solution gas of Section 3). With a low liquid
rate the separator liquid washout (Eq. 8.3) is slow and usually sets the purge time.

**Fluid.** Black-oil correlations; no gas dissolved in the water; constant surface tension
(input); oil and water without slip; undersaturated oil at its bubble-point properties.

**Thermal.** By default, linear temperature between wellhead and separator. With the
heat-transfer option (Section 6.8): steady wall conduction with constant ambient temperature and
outer coefficient along the line, constant heat capacities, no Joule-Thomson effect in the line
or the choke, and one update of the temperature (march, temperature, march again).

**Pipe sections.** A change of diameter only changes the pipe of the segments on each side
(Section 6.1): the local loss of an expansion or a contraction and the change of kinetic energy
across it are not modelled. They are small next to the friction of a flowline but can matter
for a large change of diameter at high velocity.

**Hydraulics.** The closures and their simplifications are those of Section 5: no droplet
entrainment in annular flow, slug friction on the unit average with the slip density, the
Beggs & Brill correlation with the rough-pipe no-slip factor.

**Validity.** Each correlation has the range of the data it was fitted to. The PVT correlations
are for black oils (not volatile oils or condensates); the choke correlations are for the
critical flow of Gilbert's field data or the mechanistic assumptions of Sachdeva et al.

## 12. References

The key in the first column names the file in the project's `references/` folder (Appendix C) and
is the identifier the code comments use.

| Key     | Reference                                                                                                                                                                                                            | Used in                                            |
| ------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- |
| `AB17`  | Al-Safran, E.M., Brill, J.P. (2017). Applied Multiphase Flow in Pipes and Flow Assurance: Oil and Gas Production. SPE.                                                                                               | Eqs. 3.24, 3.27, 5.37 to 5.42, 7.11                |
| `AH87`  | Andritsos, N., Hanratty, T.J. (1987). Influence of interfacial waves in stratified gas-liquid flows. AIChE J. 33(3), 444–454.                                                                                        | Eqs. 5.11, 5.12                                    |
| `AS64`  | Abramowitz, M., Stegun, I.A. (1964). Handbook of Mathematical Functions. National Bureau of Standards, formula 7.1.26.                                                                                               | Eq. 10.5                                           |
| `BA86`  | Barnea, D. (1986). Transition from annular flow and from dispersed bubble flow, unified models for the whole range of pipe inclinations. Int. J. Multiphase Flow 12(5), 733–744.                                     | Eqs. 5.21 to 5.24, 5.28                            |
| `BA87`  | Barnea, D. (1987). A unified model for predicting flow-pattern transitions for the whole range of pipe inclinations. Int. J. Multiphase Flow 13(1), 1–12.                                                            | Eqs. 5.16 to 5.19, 5.28                            |
| `BB73`  | Beggs, H.D., Brill, J.P. (1973). A study of two-phase flow in inclined pipes. JPT 25(5), 607–617.                                                                                                                    | Eqs. 5.36, 5.38 to 5.40, 5.43 to 5.45, 6.8 to 6.10 |
| `BE84`  | Bendiksen, K.H. (1984). An experimental investigation of the motion of long bubbles in inclined tubes. Int. J. Multiphase Flow 10(4), 467–483.                                                                       | Eqs. 5.5, 5.29                                     |
| `BE91`  | Bendiksen, K.H., Malnes, D., Moe, R., Nuland, S. (1991). The dynamic two-fluid model OLGA: theory and application. SPE Production Engineering 6(2), 171–180.                                                         | Section 11                                         |
| `BR52`  | Brinkman, H.C. (1952). The viscosity of concentrated suspensions and solutions. J. Chem. Phys. 20(4), 571.                                                                                                           | Eq. 3.32                                           |
| `BR75`  | Beggs, H.D., Robinson, J.R. (1975). Estimating the viscosity of crude oil systems. JPT 27(9), 1140–1141.                                                                                                             | Eqs. 3.25, 3.26                                    |
| `BU02`  | Brauner, N., Ullmann, A. (2002). Modeling of phase inversion phenomenon in two-phase pipe flows. Int. J. Multiphase Flow 28(7), 1177–1204.                                                                           | Eq. 3.33                                           |
| `DAK75` | Dranchuk, P.M., Abou-Kassem, J.H. (1975). Calculation of Z factors for natural gases using equations of state. J. Can. Pet. Technol. 14(3), 34–36.                                                                   | Eqs. 3.14 to 3.17                                  |
| `DJ71`  | Dowell, M., Jarratt, P. (1971). A modified regula falsi method for computing the root of an equation. BIT 11, 168–174.                                                                                               | Eq. 10.3                                           |
| `EB18`  | El-Banbi, A., Alzahabi, A., El-Maraghi, A. (2018). PVT Property Correlations: Selection and Estimation. Gulf Professional Publishing.                                                                                | Eqs. 3.3, 3.8                                      |
| `GI54`  | Gilbert, W.E. (1954). Flowing and gas-lift well performance. API Drilling and Production Practice, 126–157.                                                                                                          | Eq. 7.11 (via `AB17`)                              |
| `GL80`  | Glasø, Ø. (1980). Generalized pressure-volume-temperature correlations. JPT 32(5), 785–795.                                                                                                                          | Eqs. 3.5, 3.6, 3.10, 3.11                          |
| `GNA78` | Gregory, G.A., Nicholson, M.K., Aziz, K. (1978). Correlation of the liquid volume fraction in the slug for horizontal gas-liquid slug flow. Int. J. Multiphase Flow 4(1), 33–39.                                     | Eq. 5.30                                           |
| `ES25`  | ESSS (2025). ALFAsim 2025.1 Technical Manual: Hydrodynamic Model (Energy Equation, Wall Heat Transfer Term) and Fluid and PVT Models. https://docs.esss.com/alfasim/v2025_1_0/en/modules/technical-manual/index.html | Section 6.8, Eqs. 6.18, 6.19, 6.21                 |
| `HA83`  | Haaland, S.E. (1983). Simple and explicit formulas for the friction factor in turbulent pipe flow. J. Fluids Eng. 105(1), 89–90.                                                                                     | Eq. 4.2                                            |
| `IN07`  | Incropera, F.P., DeWitt, D.P., Bergman, T.L., Lavine, A.S. (2007). Fundamentals of Heat and Mass Transfer, 6th ed. Wiley.                                                                                            | Eq. 6.21, carbon steel, outer coefficients         |
| `LE99`  | Levenspiel, O. (1999). Chemical Reaction Engineering, 3rd ed. Wiley, ch. 14.                                                                                                                                         | Eqs. 8.4, 8.5                                      |
| `LGE66` | Lee, A.L., Gonzalez, M.H., Eakin, B.E. (1966). The viscosity of natural gases. JPT 18(8), 997–1000.                                                                                                                  | Eqs. 3.28 to 3.30                                  |
| `LM49`  | Lockhart, R.W., Martinelli, R.C. (1949). Proposed correlation of data for isothermal two-phase, two-component flow in pipes. Chem. Eng. Prog. 45(1), 39–48.                                                          | Eq. 5.27 (via `SH06`)                              |
| `MC90`  | McCain, W.D. (1990). The Properties of Petroleum Fluids, 2nd ed. PennWell.                                                                                                                                           | Eq. 3.23                                           |
| `MC91`  | McCain, W.D. (1991). Reservoir-fluid property correlations: state of the art. SPE Reservoir Engineering 6(2), 266–272.                                                                                               | Eqs. 3.21 to 3.23                                  |
| `MO44`  | Moody, L.F. (1944). Friction factors for pipe flow. Trans. ASME 66(8), 671–684.                                                                                                                                      | Section 2.1 (roughness of the materials)           |
| `PA79`  | Payne, G.A., Palmer, C.M., Brill, J.P., Beggs, H.D. (1979). Evaluation of inclined-pipe, two-phase liquid holdup and pressure-loss correlations using experimental data. JPT 31(9), 1198–1208.                       | Eqs. 5.42, 5.43                                    |
| `SA86`  | Sachdeva, R., Schmidt, Z., Brill, J.P., Blais, R.M. (1986). Two-phase flow through chokes. SPE 15657.                                                                                                                | Eqs. 7.5 to 7.10                                   |
| `SH06`  | Shoham, O. (2006). Mechanistic Modeling of Gas-Liquid Two-Phase Flow in Pipes. SPE.                                                                                                                                  | Eqs. 5.27, 5.37, 5.40, 5.41                        |
| `ST47`  | Standing, M.B. (1947). A pressure-volume-temperature correlation for mixtures of California oils and gases. API Drilling and Production Practice, 275–286.                                                           | Eqs. 3.3, 3.8 (origin)                             |
| `ST81`  | Standing, M.B. (1981). Volumetric and Phase Behavior of Oil Field Hydrocarbon Systems, 9th printing. SPE.                                                                                                            | Eqs. 3.3, 3.8 (via `EB18`)                         |
| `SU85`  | Sutton, R.P. (1985). Compressibility factors for high-molecular-weight reservoir gases. SPE 14265.                                                                                                                   | Eqs. 3.12, 3.13                                    |
| `TA54`  | Taylor, G.I. (1954). The dispersion of matter in turbulent flow through a pipe. Proc. R. Soc. Lond. A 223, 446–468.                                                                                                  | Eq. 6.14                                           |
| `TB90`  | Taitel, Y., Barnea, D. (1990). Two-phase slug flow. Advances in Heat Transfer 20, 83–132.                                                                                                                            | Eq. 5.32                                           |
| `TD76`  | Taitel, Y., Dukler, A.E. (1976). A model for predicting flow regime transitions in horizontal and near horizontal gas-liquid flow. AIChE J. 22(1), 47–55.                                                            | Eqs. 5.6 to 5.10, 5.13, 5.14, 5.26                 |
| `TSB89` | Taitel, Y., Shoham, O., Brill, J.P. (1989). Simplified transient solution and simulation of two-phase flow in pipelines. Chem. Eng. Sci. 44(6), 1353–1359.                                                           | Section 11                                         |
| `VB80`  | Vasquez, M., Beggs, H.D. (1980). Correlations for fluid physical property prediction. JPT 32(6), 968–970.                                                                                                            | Eqs. 3.4, 3.9                                      |
| `VW50`  | van Wingen, N. (1950). Viscosity of air, water, natural gas, crude oil and its associated gases at oil-field temperatures and pressures. In Secondary Recovery of Oil in the United States, 2nd ed. API.             | Eq. 3.27 (via `AB17`)                              |
| `WA69`  | Wallis, G.B. (1969). One-Dimensional Two-Phase Flow. McGraw-Hill.                                                                                                                                                    | Eq. 5.23                                           |
| `XSB90` | Xiao, J.J., Shoham, O., Brill, J.P. (1990). A comprehensive mechanistic model for two-phase flow in pipelines. SPE 20631.                                                                                            | Section 5.3, Eqs. 5.29, 5.31, 5.32                 |
| `ZF65`  | Zuber, N., Findlay, J.A. (1965). Average volumetric concentration in two-phase flow systems. J. Heat Transfer 87(4), 453–468.                                                                                        | Eq. 5.34                                           |

## 13. Sources of each equation

This section says where each equation of this document comes from, so that it can be checked
against the original. The **Key** column refers to Section 12, and Appendix C gives the file
of each key in the project's `references/` folder. Equation, table and page numbers are those of
the source, with page numbers as printed (journal pages for articles). **Via** names a
secondary source when the equation was taken from it rather than from the original.

Status:

- **Checked**: the equation was compared with the source PDF and matches the code.
- **Note**: the code differs from the source or the attribution needs a comment; see
  Section 13.2.
- **Pending**: the source is not yet in the `references/` folder, or the exact equation number
  has not been located.
- **Own**: a definition, unit conversion or modelling choice of the Purge Lab, with no
  specific source.

### 13.1 Equation table

| Doc Eq.          | Quantity                                   | Key     | Location in the source                                                       | Via                                      | Status                  |
| ---------------- | ------------------------------------------ | ------- | ---------------------------------------------------------------------------- | ---------------------------------------- | ----------------------- |
| 2.1 to 2.7       | Pressures, geometry, surface rates         | –       | –                                                                            | –                                        | Own                     |
| 2.1 (table)      | Absolute roughness of the pipe materials   | `MO44`  | Fig. 1 (values in ft)                                                        | –                                        | To check                |
| 3.1, 3.2         | Unit conversions, oil specific gravity     | –       | standard definitions                                                         | –                                        | Own                     |
| 3.3              | $`R_s`$, Standing                          | `ST81`  | equation form of the `ST47` chart                                            | `EB18`, App. A, item 19 (PDF p. 268)     | Note (13.2.1)           |
| 3.4              | $`R_s`$, Vasquez & Beggs                   | `VB80`  | Eq. (2), p. 969                                                              | –                                        | Note (13.2.13)          |
| 3.5              | $`p_b^{*}`$ from $`p`$, Glasø              | `GL80`  | Eq. (6b), p. 788, solved for $`\log p_b^{*}`$                                | –                                        | Checked                 |
| 3.6              | $`R_s`$ from $`p_b^{*}`$, Glasø            | `GL80`  | Eq. (6a), p. 786                                                             | –                                        | Checked                 |
| 3.7              | Saturated or undersaturated                | –       | –                                                                            | –                                        | Own                     |
| 3.8              | $`B_o`$, Standing                          | `ST81`  | equation form of the `ST47` chart                                            | `EB18`, App. A, item 39 (PDF p. 277)     | Note (13.2.1)           |
| 3.9              | $`B_o`$, Vasquez & Beggs                   | `VB80`  | Eq. (3), p. 969                                                              | –                                        | Checked                 |
| 3.10, 3.11       | $`B_o`$, Glasø                             | `GL80`  | Eqs. (8a), (8b), p. 788                                                      | –                                        | Checked                 |
| 3.12             | $`p_{pc}`$                                 | `SU85`  | Eq. (14), p. 3                                                               | –                                        | Note (13.2.2)           |
| 3.13             | $`T_{pc}`$                                 | `SU85`  | Eq. (15), p. 3                                                               | –                                        | Checked                 |
| 3.14 to 3.17     | $`Z`$ factor                               | `DAK75` | Eqs. (2), (3), pp. 34–35                                                     | –                                        | Checked                 |
| 3.18 to 3.20     | $`B_g`$, $`\rho_G`$, live-oil density      | –       | real-gas law, mass balance                                                   | –                                        | Own                     |
| 3.21, 3.22       | $`\Delta V_{wT}`$, $`\Delta V_{wp}`$       | `MC91`  | Eqs. (50), (51), p. 269                                                      | –                                        | Checked                 |
| 3.23             | $`B_w`$                                    | `MC91`  | Eq. (49), p. 269                                                             | `MC90`, Eq. (16-1), p. 446               | Checked                 |
| 3.24             | $`\rho_w`$                                 | `AB17`  | Eq. (B-52), App. B                                                           | –                                        | Checked                 |
| 3.25             | Dead-oil viscosity                         | `BR75`  | Eq. (1), p. 1140                                                             | –                                        | Checked                 |
| 3.26             | Live-oil viscosity                         | `BR75`  | Eq. (2), p. 1140                                                             | –                                        | Checked                 |
| 3.27             | Water viscosity                            | `VW50`  | –                                                                            | `AB17`, Eq. (B-53), p. 297               | Note (13.2.4)           |
| 3.28 to 3.30     | Gas viscosity                              | `LGE66` | Eqs. (6) to (9), p. 999                                                      | –                                        | Checked                 |
| 3.31             | Liquid viscosity without emulsion          | –       | volume average                                                               | –                                        | Own                     |
| 3.32             | Emulsion viscosity                         | `BR52`  | –                                                                            | –                                        | Pending (not in folder) |
| 3.33             | Inversion water fraction                   | `BU02`  | equal-density form                                                           | –                                        | Note (13.2.16)          |
| 4.1              | Reynolds number                            | –       | standard definition                                                          | –                                        | Own                     |
| 4.2              | Turbulent friction factor                  | `HA83`  | Eq. (5), p. 89                                                               | –                                        | Checked                 |
| 4.3              | Laminar factor and transition ramp         | –       | $`64/\mathrm{Re}`$; ramp 2300 to 4000                                        | –                                        | Own                     |
| 4.4, 4.5         | Fanning factor, Darcy-Weisbach             | –       | standard definitions                                                         | –                                        | Own                     |
| 5.1 to 5.4       | Superficial velocities, mixture properties | –       | standard definitions                                                         | –                                        | Own                     |
| 5.5              | $`C_0`$, $`v_d`$ of elongated bubbles      | `BE84`  | $`C_0(\theta)`$ p. 475; Eq. [10], p. 479; $`\mathrm{Fr} > 3.5`$ pp. 477, 482 | –                                        | Checked                 |
| 5.6 to 5.10      | Stratified geometry and shear stresses     | `TD76`  | Eqs. (10) to (16), p. 49                                                     | –                                        | Note (13.2.10)          |
| 5.11, 5.12       | Wavy interfacial friction                  | `AH87`  | Eqs. (28) to (30), p. 451                                                    | –                                        | Checked                 |
| 5.13             | Combined momentum balance                  | `TD76`  | Eqs. (3), (4), (6), p. 49                                                    | –                                        | Checked                 |
| 5.14             | Stratified stability (KH)                  | `TD76`  | Eqs. (23), (24), p. 50                                                       | –                                        | Checked                 |
| 5.15             | Stratified closure                         | `TD76`  | follows from Eqs. (3), (4)                                                   | –                                        | Checked                 |
| 5.16 to 5.19     | Dispersed-bubble transition                | `BA87`  | Eqs. [5] to [8], p. 3                                                        | –                                        | Checked                 |
| 5.20             | Dispersed-bubble closure                   | –       | no-slip homogeneous flow                                                     | –                                        | Own                     |
| 5.21, 5.22       | Annular geometry                           | `BA86`  | film model of Eqs. [3], [6], [8], p. 735                                     | –                                        | Checked                 |
| 5.23             | Annular interfacial friction               | `WA69`  | Ch. 11                                                                       | –                                        | Pending (13.2.11)       |
| 5.24, 5.25       | Annular momentum balance and closure       | `BA86`  | Eq. [3], p. 735                                                              | –                                        | Checked                 |
| 5.26, 5.27       | $`X^2`$ and $`Y`$                          | `BA86`  | Eqs. [6], [8], p. 735                                                        | `SH06` (origin `LM49`)                   | Checked                 |
| 5.28             | Annular acceptance                         | `BA87`  | Eqs. [16], [17], pp. 7–8; `BA86` Eq. [12], p. 737                            | –                                        | Checked                 |
| 5.29             | Translational velocity                     | `XSB90` | Eq. (37), p. 172, with `BE84`                                                | –                                        | Checked                 |
| 5.30             | Slug-body holdup                           | `GNA78` | Table 3, p. 37                                                               | –                                        | Checked                 |
| 5.31             | Small-bubble velocity                      | `XSB90` | Eq. (38), p. 172                                                             | –                                        | Note (13.2.9)           |
| 5.32             | Unit-average void fraction                 | `TB90`  | Eq. (9), p. 88                                                               | `XSB90` Eq. (28), p. 171                 | Checked                 |
| 5.33             | Slug frictional gradient                   | –       | simplification of `TB90`                                                     | –                                        | Note (13.2.12)          |
| 5.34, 5.35       | Drift flux                                 | `ZF65`  | Eqs. (37), (41), p. 456                                                      | –                                        | Checked                 |
| 5.36             | B&B flow parameters                        | `BB73`  | definitions, pp. 612–613                                                     | –                                        | Checked                 |
| 5.37             | Revised flow-pattern map                   | `SH06`  | Eqs. 3.7 to 3.12, pp. 59–60                                                  | `AB17`, §4.7.1, pp. 52–53                | Note (13.2.6)           |
| 5.38             | Horizontal holdup                          | `BB73`  | Table 1, Eqs. (19) to (25), p. 613                                           | `AB17`, Eqs. 4.8 to 4.13, pp. 58–59      | Checked                 |
| 5.39             | Inclination coefficient $`C`$              | `BB73`  | Table 1, p. 613                                                              | `AB17`, Eqs. 4.8 to 4.13, pp. 58–59      | Checked                 |
| 5.40             | Inclination factor $`\psi`$                | `BB73`  | Eq. (11), p. 613                                                             | –                                        | Note (13.2.7)           |
| 5.41             | Transition interpolation                   | `AB17`  | Eqs. 4.8 to 4.13, pp. 58–59                                                  | `SH06`                                   | Checked                 |
| 5.42             | Payne holdup factors                       | `PA79`  | –                                                                            | `AB17`, p. 59                            | Note (13.2.8)           |
| 5.43             | Rough-pipe no-slip factor                  | `PA79`  | p. 1205                                                                      | –                                        | Checked                 |
| 5.44, 5.45       | Two-phase friction factor                  | `BB73`  | Eqs. (13), (14), (16), p. 613                                                | –                                        | Checked                 |
| 6.1 to 6.7       | Segments, temperature, local state         | –       | –                                                                            | –                                        | Own                     |
| 6.8              | Total pressure gradient                    | –       | momentum balance                                                             | –                                        | Own                     |
| 6.9, 6.10        | Gradient with acceleration term            | `BB73`  | Eq. (1), p. 608; Eq. (A-15), p. 617                                          | –                                        | Checked                 |
| 6.11             | Mid-point march                            | –       | explicit mid-point rule                                                      | –                                        | Own                     |
| 6.12, 6.13, 6.16 | Inventories, transit times, pressure drops | –       | –                                                                            | –                                        | Own                     |
| 6.18             | Energy balance with wall heat exchange     | `ES25`  | Hydrodynamic Model, Eq. 7 (steady, no kinetic and JT terms)                  | –                                        | Own simplification      |
| 6.19             | Overall coefficient, wall layers           | `ES25`  | Hydrodynamic Model, Eqs. 8 to 12                                             | –                                        | Checked (see 13.2)      |
| 6.20             | Heat capacity of the flow                  | –       | ideal gas $`c_p`$, Appendix A                                                | –                                        | Own                     |
| 6.21             | Inner film coefficient                     | `IN07`  | Eqs. 8.55, 8.60; $`k_o`$: `ES25` Fluid and PVT, Eq. 132                      | –                                        | To check                |
| 6.22             | Exact solution over a segment              | –       | linear ODE                                                                   | –                                        | Own                     |
| 6.17             | Separator pressure with no choke           | –       | –                                                                            | –                                        | Own                     |
| 6.14             | Axial dispersion coefficient               | `TA54`  | Eq. (4.19), p. 453                                                           | –                                        | Checked                 |
| 6.15             | Variance of the transit time               | –       | sum of segment variances                                                     | –                                        | Own                     |
| 7.1 to 7.4       | Upstream state of the choke                | –       | mass balance                                                                 | –                                        | Own                     |
| 7.5 to 7.9       | Sachdeva choke model                       | `SA86`  | Eqs. (2) to (7), p. 3; Eq. (A.18), p. 7                                      | –                                        | Checked                 |
| 7.10             | Discharge coefficient                      | `SA86`  | $`C_d`$ 0.75 to 0.85, p. 8                                                   | –                                        | Checked                 |
| 7.11             | Gilbert correlation                        | `GI54`  | –                                                                            | `AB17`, Eq. 6.17, Table 6.1, pp. 133–134 | Note (13.2.5)           |
| 7.12 to 7.15     | Calibration, bean and rate solvers         | –       | –                                                                            | –                                        | Own                     |
| 8.1, 8.2         | Line outlet                                | –       | normal front, sharp front                                                    | –                                        | Own                     |
| 8.3 to 8.5       | Separator stages                           | `LE99`  | ch. 14, tanks in series                                                      | –                                        | Pending (not in folder) |
| 8.6 to 8.11      | Purge criteria, schematic                  | –       | –                                                                            | –                                        | Own                     |
| 9.1 to 9.5       | Operational checks                         | –       | screening rules                                                              | –                                        | Own                     |
| 10.1             | Newton step for $`Z`$                      | –       | Newton's method                                                              | –                                        | Own                     |
| 10.2             | Damped fixed point for $`y_c`$             | –       | –                                                                            | –                                        | Own                     |
| 10.3             | Illinois false position                    | `DJ71`  | rules p. 169; efficiency index 1.442, p. 170                                 | –                                        | Checked                 |
| 10.4             | Time grid                                  | –       | –                                                                            | –                                        | Own                     |
| 10.5             | Error function                             | `AS64`  | formula 7.1.26                                                               | –                                        | Pending (not in folder) |

### 13.2 Differences between the code and the sources

1. **Standing (3.3, 3.8).** Standing (1947) published charts. The equations are the forms
   Standing gave in 1981, taken here from El-Banbi et al. (2018, Appendix A). El-Banbi's item 38
   is a different fit of the 1947 $`B_{ob}`$ and is not the one used.
2. **Sutton (3.12).** The original Eq. (14) has 131.0; the code uses 131.07, the value most
   textbooks quote. The difference in $`p_{pc}`$ is 0.07 psi per unit of gas gravity.
3. **Water volume factor (3.21 to 3.23).** McCain (1990, Eq. 16-1) gives the product form with
   charts only; the polynomial fits of its two terms are McCain (1991, Eqs. 49 to 51), which the
   code follows.
4. **Water viscosity (3.27).** The exponential form is van Wingen's (1950), quoted by
   Al-Safran & Brill (2017, Eq. B-53). It ignores pressure and salinity.
5. **Gilbert (7.11).** The classic form uses $`p_1`$ in psig, bean size in 64ths of an inch and
   the rate in STB/d; Al-Safran & Brill (2017) give it with Table 6.1 (b = 194.1 in SI). The
   code converts to field units before applying it.
6. **Revised Beggs & Brill map (5.37).** The code follows Shoham (2006), whose $`L_3`$ exponent
   is −1.4516. Al-Safran & Brill (2017, §4.7.1) print −1.468, probably a typo. The original
   1973 map (BB73 Eqs. 9 and 10) is not used.
7. **Inclination factor (5.40).** Beggs & Brill (1973, Eq. 11) use 1/3; the code uses 0.333.
   The coefficient differs by 0.1 %, which is negligible, and was kept.
8. **Payne factors (5.42).** The factors 0.924 (uphill) and 0.685 (downhill) are quoted by
   Al-Safran & Brill (2017, p. 59) and attributed to Payne et al. (1979), but they do not appear
   in the 1979 JPT paper. The paper does contain the rough-pipe friction factor (Eq. 5.43).
9. **Small-bubble velocity (5.31).** The code uses Xiao et al. (1990, Eq. 38). Taitel & Barnea
   (1990, Eqs. 56–57, p. 108) give a different expression (coefficient 1.54 and exponent $`n`$),
   which is not used.
10. **Stratified friction (5.10).** Taitel & Dukler (1976) use Blasius-type factors
    ($`f = C\,\mathrm{Re}^{-n}`$); the code uses the Haaland factor of Eq. (4.3) with the wall
    roughness.
11. **Annular interfacial friction (5.23).** The factor $`(1 + 300\,\delta/D)`$ is Wallis (1969,
    Ch. 11), applied to the smooth-pipe factor of the gas core. The equation number in Wallis
    is still to be confirmed (page with Eqs. 11.5 to 11.11 already located).
12. **Slug friction (5.33).** The code applies the wall friction to the whole unit with the slip
    mixture properties; Taitel & Barnea (1990) apply it to the slug body and the film
    separately.
13. **Vasquez & Beggs gas gravity (3.4).** The paper corrects the gas gravity to a separator at
    100 psig (Eq. 1). The code uses the input gas gravity without that correction.
14. **Downhill holdup floor.** The lower limit $`H_L \ge 10^{-3}`$ for downhill Beggs & Brill
    flow (Section 5.5) is a numerical safeguard of the code, not part of the correlation.
15. **Friction ramp (4.3).** Laminar flow up to Re = 2300 and a linear blend to the Haaland value
    at Re = 4000 is a choice of the code, made to keep the pressure gradient continuous.
16. **Emulsion inversion (3.33).** Brauner & Ullmann (2002) place the inversion with a criterion
    that also contains the oil-to-water density ratio. With the densities taken as equal it
    reduces to Eq. (3.33), which is also where the two branches of the Brinkman viscosity meet.
    The full form, its equation number and page are to be checked in the paper, which is not
    yet in the `references/` folder; the equal-density form is quoted in the DOE/NETL report
    DE-FC26-03NT15403 (2008), section "Phase inversion".
17. **Roughness of the materials (Section 2.1).** The values are those of the Moody (1944)
    diagram, converted from feet; they are typical of new pipe. The figure and the page are to be
    checked in the paper, which is not yet in the `references/` folder. Old, corroded or scaled
    pipe is rougher: enter the roughness directly.
18. **Wall layers (6.19).** ALFAsim (`ES25`, Eq. 12) prints the layer resistance as
    $`r_w/(k\ln(r_{i+1}/r_i))`$; the code uses the conduction resistance of a cylindrical layer,
    $`r_w\ln(r_{i+1}/r_i)/k`$, referred to the inner wall, which is what the overall coefficient
    of Eq. 11 needs (the printed form decreases as the layer gets thicker).
19. **Inner film and fluid properties (6.20, 6.21).** ALFAsim computes the enthalpy from the PVT
    and does not give its inner film correlation; the code uses constant heat capacities,
    Dittus-Boelter on the no-slip mixture and a constant gas conductivity. The properties of
    carbon steel (`IN07` Table A.1) and the outer coefficients (`IN07` Table 1.1) are to be
    checked in the book, which is not yet in the `references/` folder; polypropylene has a
    typical value of pipeline coatings, to be replaced by the ALFAsim material library.

## Appendix A. Constants

| Constant                                          | Value              | Code name                 |
| ------------------------------------------------- | ------------------ | ------------------------- |
| Gravitational acceleration                        | 9.80665 m/s²       | `G`                       |
| Standard pressure                                 | 101 325 Pa         | `P_SC`                    |
| Standard temperature                              | 288.706 K (60 °F)  | `T_SC`                    |
| Atmospheric pressure added to gauge pressures     | 1.01325 bar        | `P_ATM_BAR`               |
| Universal gas constant                            | 8.314462 J/(mol·K) | `R_GAS`                   |
| Molar mass of air                                 | 28.97 g/mol        | `M_AIR`                   |
| Density of fresh water at standard conditions     | 999.0 kg/m³        | `RHO_W_SC`                |
| Density of air at standard conditions             | 1.2232 kg/m³       | `RHO_AIR_SC`              |
| scf/STB per Sm³/Sm³                               | 5.6146             | `SCF_PER_STB_PER_SM3_SM3` |
| m³ per stock-tank barrel                          | 0.158987           | `M3_PER_STB`              |
| Pa per psi                                        | 6894.757           | in `psia`                 |
| Largest laminar Reynolds number                   | 2300               | `RE_LAMINAR`              |
| Fully turbulent Reynolds number                   | 4000               | `RE_TURBULENT`            |
| Oil heat capacity (choke, energy balance)         | 2000 J/(kg·K)      | `CP_OIL`                  |
| Water heat capacity (choke, energy balance)       | 4180 J/(kg·K)      | `CP_WATER`                |
| Water thermal conductivity                        | 0.613 W/(m·K)      | `K_WATER`                 |
| Gas thermal conductivity                          | 0.03 W/(m·K)       | `K_GAS`                   |
| Inner film: laminar up to, Dittus-Boelter from    | Re 2300, Re 10 000 | `RE_LAMINAR_HT`, `RE_DB`  |
| Gilbert critical pressure ratio                   | 0.588              | `GILBERT_Y_CRIT`          |
| Time steps of the transport                       | 1500               | `N_STEPS`                 |
| Gas density at atmospheric conditions in Eq. 5.12 | 1.2 kg/m³          | in `stratified`           |

## Appendix B. Equations and the code that implements them

Block and function names refer to the engine blocks of `Purge_Lab.html` (`PurgeLab.<block>`).

| Equations                          | Block                           | Function                                             |
| ---------------------------------- | ------------------------------- | ---------------------------------------------------- |
| 2.1                                | `units`                         | `bargToPa`                                           |
| 2.2                                | `hydraulics`                    | `pipeSections`                                       |
| 2.3 to 2.7                         | `hydraulics`                    | `surfaceRates` (2.6: also `steady`, `upstreamState`) |
| 3.1                                | `units`                         | `psia`, `degF`, `degR`                               |
| 3.2, 3.7, 3.12, 3.13, 3.18 to 3.30 | `pvt`                           | `pvt`                                                |
| 3.31 to 3.33                       | `pvt`                           | `liquidViscosity`                                    |
| 3.3 to 3.6                         | `pvt`                           | `solutionGor`                                        |
| 3.8 to 3.11                        | `pvt`                           | `oilFvf`                                             |
| 3.14 to 3.17, 10.1                 | `pvt`                           | `zDAK`                                               |
| 4.1, 4.5                           | (at each use)                   |                                                      |
| 4.2                                | `friction`                      | `haaland`                                            |
| 4.3                                | `friction`                      | `darcy`                                              |
| 4.4                                | `friction`                      | `fanning`                                            |
| 5.1 to 5.4                         | `hydraulics`, `holdup`          | `steady` (local state), each closure                 |
| 5.5                                | `holdup`                        | `bendiksen`                                          |
| 5.6 to 5.15                        | `holdup`                        | `stratified`                                         |
| 5.16 to 5.20, 5.26 to 5.33         | `holdup`                        | `flowPattern`                                        |
| 5.21 to 5.25                       | `holdup`                        | `annular`                                            |
| 5.34, 5.35                         | `holdup`                        | `driftFlux`                                          |
| 5.36 to 5.45                       | `holdup`                        | `beggsBrill`                                         |
| 6.1 to 6.3 (and sections)          | `hydraulics`                    | `buildSegments`                                      |
| 6.4 to 6.16                        | `hydraulics`                    | `steady`                                             |
| 6.18 to 6.22                       | `hydraulics`                    | `temperatureProfile`, `steady`                       |
| 6.17                               | `hydraulics`                    | `separatorPressure`                                  |
| 7.1 to 7.4                         | `choke`                         | `upstreamState`                                      |
| 7.5, 7.6, 7.10 to 7.12             | `choke`                         | `chokeRate`                                          |
| 7.7, 10.2                          | `choke`                         | `sachdevaYc`                                         |
| 7.8, 7.9                           | `choke`                         | `sachdevaFlux`                                       |
| 7.13                               | `choke`                         | `chokeBeanFor`                                       |
| 7.14                               | `choke`                         | `calibrateChoke`                                     |
| 7.15                               | `choke`                         | `solveChoke`                                         |
| 8.1 to 8.10, 10.4                  | `transport`                     | `transient`                                          |
| 8.1, 10.5                          | `transport`                     | `phi`, `erf`                                         |
| 8.11                               | `transport`                     | `lineState`                                          |
| 9.1                                | `model`                         | `feasibility`                                        |
| 9.2                                | `hydraulics`                    | `maxRate`                                            |
| 9.3, 9.4                           | `model`                         | `run`                                                |
| 9.5, 9.6                           | page, interface block `results` | `buildChecks`                                        |
| 9.7                                | page, interface block `studies` | `renderCmp`                                          |
| 10.3                               | `hydraulics`                    | `illinoisLog`                                        |

## Appendix C. Reference files

The references are kept as PDFs in the project's `references/` folder, named
`<year>-<article|book>-<first-author>-<short-title>.pdf`. The Drive link of each file will be
added in the last column once the folder is uploaded; the code comments use the same keys and
links.

| Key     | File                                                                                | Drive link |
| ------- | ----------------------------------------------------------------------------------- | ---------- |
| `AB17`  | `2017-book-al-safran-brill-applied-multiphase-flow-pipes-flow-assurance.pdf`        | (to add)   |
| `AH87`  | `1987-article-andritsos-hanratty-interfacial-waves-stratified-gas-liquid-flow.pdf`  | (to add)   |
| `AS64`  | not in the folder yet                                                               | –          |
| `BA86`  | `1986-article-barnea-transition-annular-dispersed-bubble-flow.pdf`                  | (to add)   |
| `BA87`  | `1987-article-barnea-unified-model-flow-pattern-transitions.pdf`                    | (to add)   |
| `BB73`  | `1973-article-beggs-brill-two-phase-flow-inclined-pipes.pdf`                        | (to add)   |
| `BE84`  | `1984-article-bendiksen-long-bubbles-inclined-tubes.pdf`                            | (to add)   |
| `BE91`  | `1991-article-bendiksen-dynamic-two-fluid-model-olga.pdf`                           | (to add)   |
| `BR52`  | not in the folder yet                                                               | –          |
| `BR75`  | `1975-article-beggs-robinson-viscosity-crude-oil-systems.pdf`                       | (to add)   |
| `BU02`  | not in the folder yet                                                               | –          |
| `DAK75` | `1975-article-dranchuk-abou-kassem-z-factors-natural-gases-eos.pdf`                 | (to add)   |
| `DJ71`  | `1971-article-dowell-jarratt-modified-regula-falsi-method.pdf`                      | (to add)   |
| `EB18`  | `2018-book-el-banbi-pvt-property-correlations.pdf`                                  | (to add)   |
| `GI54`  | not in the folder yet                                                               | –          |
| `GL80`  | `1980-article-glaso-generalized-pvt-correlations.pdf`                               | (to add)   |
| `GNA78` | `1978-article-gregory-liquid-volume-fraction-slug-horizontal-flow.pdf`              | (to add)   |
| `ES25`  | online (link in Section 12)                                                         | –          |
| `HA83`  | `1983-article-haaland-explicit-friction-factor-turbulent-pipe-flow.pdf`             | (to add)   |
| `IN07`  | not in the folder yet                                                               | –          |
| `LE99`  | not in the folder yet                                                               | –          |
| `LGE66` | `1966-article-lee-gonzalez-eakin-viscosity-natural-gases.pdf`                       | (to add)   |
| `LM49`  | not in the folder yet                                                               | –          |
| `MC90`  | `1990-book-mccain-properties-petroleum-fluids.pdf`                                  | (to add)   |
| `MC91`  | `1991-article-mccain-reservoir-fluid-property-correlations-state-of-the-art.pdf`    | (to add)   |
| `MO44`  | not in the folder yet                                                               | –          |
| `PA79`  | `1979-article-payne-inclined-pipe-holdup-pressure-loss-correlations.pdf`            | (to add)   |
| `SA86`  | `1986-article-sachdeva-two-phase-flow-through-chokes.pdf`                           | (to add)   |
| `SH06`  | `2006-book-shoham-mechanistic-modeling-gas-liquid-flow-pipes.pdf`                   | (to add)   |
| `ST47`  | not in the folder yet                                                               | –          |
| `ST81`  | not in the folder yet                                                               | –          |
| `SU85`  | `1985-article-sutton-compressibility-factors-high-molecular-weight-gases.pdf`       | (to add)   |
| `TA54`  | `1954-article-taylor-dispersion-matter-turbulent-pipe-flow.pdf`                     | (to add)   |
| `TB90`  | `1990-article-taitel-barnea-two-phase-slug-flow.pdf`                                | (to add)   |
| `TD76`  | `1976-article-taitel-dukler-flow-regime-transitions-horizontal-gas-liquid-flow.pdf` | (to add)   |
| `TSB89` | `1989-article-taitel-simplified-transient-solution-two-phase-flow-pipelines.pdf`    | (to add)   |
| `VB80`  | `1980-article-vazquez-beggs-fluid-physical-property-correlations.pdf`               | (to add)   |
| `VW50`  | not in the folder yet                                                               | –          |
| `WA69`  | `1969-book-wallis-one-dimensional-two-phase-flow.pdf`                               | (to add)   |
| `XSB90` | `1990-article-xiao-mechanistic-model-two-phase-flow-pipelines.pdf`                  | (to add)   |
| `ZF65`  | `1965-article-zuber-findlay-average-volumetric-concentration-two-phase-flow.pdf`    | (to add)   |
